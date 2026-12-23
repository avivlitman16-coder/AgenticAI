import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { waitForDb, initSchema, pool } from "./db.js";
import { createProjectsMcpServer } from "./mcp.js";
import { seedDatabase } from "../../data/seed.js";

async function prepare() {
  await waitForDb();
  await initSchema();
  const count = await pool.query("SELECT COUNT(*)::int AS count FROM projects");
  if (count.rows[0].count === 0) {
    const seeded = await seedDatabase();
    console.error(`Seeded ${seeded.projects} projects and ${seeded.chunks} RAG chunks`);
  }
}

await prepare();

serveStdio(() => createProjectsMcpServer(), {
  onerror: (error) => console.error("Queue projects MCP stdio error:", error),
});

console.error("Queue projects MCP server running on stdio");
