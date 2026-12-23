import fs from "node:fs/promises";
import { hashCode, normalizePhone } from "../server/src/auth.js";
import { config } from "../server/src/config.js";
import { pool, resetSchema, waitForDb, mapProject } from "../server/src/db.js";
import { reindexAll } from "../server/src/rag.js";

async function loadProjects() {
  const raw = JSON.parse(await fs.readFile(config.dataFile, "utf8"));
  return raw.projects;
}

export async function seedDatabase() {
  await waitForDb();
  await resetSchema();
  const projects = await loadProjects();

  for (const project of projects) {
    await pool.query(
      `INSERT INTO projects (
        id, name, city, track, plan_number, units_existing, units_planned, stage,
        reported_status, reported_by, roles, timeline, notes, source_url, lat, lng, location_precision
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16,$17)`,
      [
        project.id,
        project.name,
        project.city,
        project.track,
        project.planNumber,
        project.unitsExisting,
        project.unitsPlanned,
        project.stage,
        project.reportedStatus,
        project.reportedBy,
        JSON.stringify(project.roles || []),
        JSON.stringify(project.timeline || []),
        JSON.stringify(project.notes || []),
        project.sourceUrl,
        project.lat,
        project.lng,
        project.locationPrecision,
      ]
    );
  }

  await pool.query(
    "INSERT INTO managers (phone, name, code_hash) VALUES ($1, $2, $3)",
    [normalizePhone(config.managerPhone), config.managerName, hashCode(config.managerCode)]
  );

  const stored = await pool.query("SELECT * FROM projects ORDER BY id");
  const chunks = await reindexAll(stored.rows.map(mapProject));
  return { projects: projects.length, chunks };
}

const isDirect = Boolean(process.argv[1] && /seed\.js$/i.test(process.argv[1]));
if (isDirect) {
  seedDatabase()
    .then((result) => {
      console.log(`Seeded ${result.projects} projects and ${result.chunks} RAG chunks`);
      return pool.end();
    })
    .catch(async (error) => {
      console.error(error);
      await pool.end();
      process.exit(1);
    });
}
