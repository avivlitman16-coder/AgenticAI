import { STAGES } from "./config.js";
import { mapProject, pool } from "./db.js";
import { reindexProject } from "./rag.js";

function httpError(status, message, code, extra = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  Object.assign(error, extra);
  return error;
}

export async function listProjects({ city, stage, q } = {}) {
  const clauses = [];
  const params = [];
  if (city) {
    params.push(city);
    clauses.push(`city = $${params.length}`);
  }
  if (stage) {
    params.push(stage);
    clauses.push(`stage = $${params.length}`);
  }
  if (q) {
    const tokens = String(q).split(/\s+/).filter((token) => token.length >= 2);
    const searchTokens = tokens.length ? tokens : [q];
    for (const token of searchTokens) {
      params.push(`%${token}%`);
      clauses.push(`(
        name ILIKE $${params.length}
        OR city ILIKE $${params.length}
        OR COALESCE(track, '') ILIKE $${params.length}
        OR COALESCE(plan_number, '') ILIKE $${params.length}
        OR COALESCE(reported_status, '') ILIKE $${params.length}
      )`);
    }
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const result = await pool.query(
    `SELECT * FROM projects ${where}
     ORDER BY units_planned DESC NULLS LAST, id`,
    params
  );
  return result.rows.map(mapProject);
}

export async function findProjects({ city, stage, name, q, cursor } = {}) {
  const items = await listProjects({ city, stage, q: q || name });
  const offset = Math.max(0, Number(cursor || 0) || 0);
  const page = items.slice(offset, offset + 5);
  const next = offset + 5 < items.length ? String(offset + 5) : null;
  return {
    total: items.length,
    nextCursor: next,
    items: page.map((project) => ({
      id: project.id,
      name: project.name,
      city: project.city,
      unitsPlanned: project.unitsPlanned,
      stage: project.stage,
    })),
  };
}

export async function getProject(id) {
  const result = await pool.query("SELECT * FROM projects WHERE id = $1", [id]);
  const project = mapProject(result.rows[0]);
  if (!project) throw httpError(404, "הפרויקט לא נמצא", "PROJECT_NOT_FOUND");
  const history = await pool.query(
    `SELECT id, manager_name, from_stage, to_stage, channel, changed_at
     FROM stage_history WHERE project_id = $1 ORDER BY changed_at DESC, id DESC`,
    [id]
  );
  return {
    ...project,
    history: history.rows.map((row) => ({
      id: row.id,
      managerName: row.manager_name,
      fromStage: row.from_stage,
      toStage: row.to_stage,
      channel: row.channel,
      changedAt: row.changed_at,
    })),
  };
}

function normalizePayload(body, { partial = false } = {}) {
  const payload = {};
  const assign = (key, value) => {
    if (value !== undefined) payload[key] = value;
  };
  assign("id", body.id);
  assign("name", body.name);
  assign("city", body.city);
  assign("track", body.track);
  assign("planNumber", body.planNumber);
  assign("unitsExisting", body.unitsExisting);
  assign("unitsPlanned", body.unitsPlanned);
  assign("stage", body.stage);
  assign("reportedStatus", body.reportedStatus);
  assign("reportedBy", body.reportedBy);
  assign("roles", body.roles);
  assign("timeline", body.timeline);
  assign("notes", body.notes);
  assign("sourceUrl", body.sourceUrl);
  assign("lat", body.lat);
  assign("lng", body.lng);
  assign("locationPrecision", body.locationPrecision);

  if (!partial) {
    if (!payload.name || !payload.city) throw httpError(400, "חסרים שם או עיר", "VALIDATION");
    if (!payload.stage) payload.stage = "start";
  }
  if (payload.stage && !STAGES.includes(payload.stage)) {
    throw httpError(400, "שלב לא חוקי", "VALIDATION");
  }
  return payload;
}

export async function createProject(body) {
  const payload = normalizePayload(body);
  const id = payload.id || `IL-N${Date.now()}`;
  const existing = await pool.query("SELECT id FROM projects WHERE id = $1", [id]);
  if (existing.rowCount) throw httpError(409, "מזהה הפרויקט כבר קיים", "DUPLICATE");

  await pool.query(
    `INSERT INTO projects (
      id, name, city, track, plan_number, units_existing, units_planned, stage,
      reported_status, reported_by, roles, timeline, notes, source_url, lat, lng, location_precision
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16,$17)`,
    [
      id,
      payload.name,
      payload.city,
      payload.track || null,
      payload.planNumber || null,
      payload.unitsExisting ?? null,
      payload.unitsPlanned ?? null,
      payload.stage,
      payload.reportedStatus || null,
      payload.reportedBy || null,
      JSON.stringify(payload.roles || []),
      JSON.stringify(payload.timeline || []),
      JSON.stringify(payload.notes || []),
      payload.sourceUrl || null,
      payload.lat ?? null,
      payload.lng ?? null,
      payload.locationPrecision || "city",
    ]
  );
  const project = await getProject(id);
  await reindexProject(project);
  return project;
}

export async function updateProject(id, body) {
  const current = await getProject(id);
  const payload = normalizePayload(body, { partial: true });
  const next = { ...current, ...payload };
  await pool.query(
    `UPDATE projects SET
      name = $2, city = $3, track = $4, plan_number = $5, units_existing = $6, units_planned = $7,
      reported_status = $8, reported_by = $9, roles = $10::jsonb, timeline = $11::jsonb, notes = $12::jsonb,
      source_url = $13, lat = $14, lng = $15, location_precision = $16, updated_at = NOW()
     WHERE id = $1`,
    [
      id,
      next.name,
      next.city,
      next.track,
      next.planNumber,
      next.unitsExisting,
      next.unitsPlanned,
      next.reportedStatus,
      next.reportedBy,
      JSON.stringify(next.roles || []),
      JSON.stringify(next.timeline || []),
      JSON.stringify(next.notes || []),
      next.sourceUrl,
      next.lat,
      next.lng,
      next.locationPrecision,
    ]
  );
  const project = await getProject(id);
  await reindexProject(project);
  return project;
}

export async function updateProjectStage({ id, from, to, manager, channel }) {
  if (!STAGES.includes(from) || !STAGES.includes(to)) {
    throw httpError(400, "שלב לא חוקי", "VALIDATION");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query("SELECT * FROM projects WHERE id = $1 FOR UPDATE", [id]);
    if (!current.rowCount) throw httpError(404, "הפרויקט לא נמצא", "PROJECT_NOT_FOUND");
    const project = mapProject(current.rows[0]);
    if (project.stage !== from) {
      throw httpError(409, "השלב כבר השתנה", "STAGE_CHANGED", { project: await getProject(id) });
    }
    await client.query("UPDATE projects SET stage = $2, updated_at = NOW() WHERE id = $1", [id, to]);
    await client.query(
      `INSERT INTO stage_history (project_id, manager_id, manager_name, from_stage, to_stage, channel)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, manager.id, manager.name, from, to, channel]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return getProject(id);
}

export async function auditSnapshot() {
  const totals = await pool.query(`
    SELECT
      COUNT(*)::int AS projects,
      COUNT(*) FILTER (WHERE city = 'ירושלים')::int AS jerusalem,
      COUNT(*) FILTER (WHERE city = 'חיפה')::int AS haifa,
      COUNT(*) FILTER (WHERE units_planned IS NULL)::int AS missing_planned,
      COALESCE(SUM(units_planned), 0)::int AS planned_sum
    FROM projects
  `);
  const byStage = await pool.query(`
    SELECT stage, COUNT(*)::int AS count, COALESCE(SUM(units_planned), 0)::int AS planned
    FROM projects GROUP BY stage
  `);
  const jerusalem = await listProjects({ city: "ירושלים" });
  return {
    ...totals.rows[0],
    byStage: Object.fromEntries(byStage.rows.map((row) => [row.stage, row])),
    jerusalemFirstFive: jerusalem.slice(0, 5).map((project) => project.name),
  };
}
