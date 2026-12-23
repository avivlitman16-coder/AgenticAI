import pg from "pg";
import { config } from "./config.js";

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

export async function waitForDb(retries = 30) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (error) {
      if (attempt === retries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

export async function initSchema() {
  await pool.query("CREATE EXTENSION IF NOT EXISTS vector");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      track TEXT,
      plan_number TEXT,
      units_existing INTEGER,
      units_planned INTEGER,
      stage TEXT NOT NULL CHECK (stage IN ('start', 'planning', 'execution', 'completed')),
      reported_status TEXT,
      reported_by TEXT,
      roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
      notes JSONB NOT NULL DEFAULT '[]'::jsonb,
      source_url TEXT,
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      location_precision TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS managers (
      id SERIAL PRIMARY KEY,
      phone TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TIMESTAMPTZ
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stage_history (
      id SERIAL PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      manager_id INTEGER REFERENCES managers(id),
      manager_name TEXT NOT NULL,
      from_stage TEXT NOT NULL,
      to_stage TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('web', 'voice')),
      changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      params JSONB NOT NULL,
      rows JSONB NOT NULL,
      missing_count INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS project_chunks (
      id SERIAL PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      city TEXT NOT NULL,
      source_url TEXT,
      chunk_type TEXT NOT NULL,
      content TEXT NOT NULL,
      embedding vector(${config.embeddingDim})
    )
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_projects_city ON projects(city)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_projects_stage ON projects(stage)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_chunks_project ON project_chunks(project_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_history_project ON stage_history(project_id, changed_at)");
}

export async function resetSchema() {
  await pool.query("DROP TABLE IF EXISTS project_chunks, stage_history, reports, projects, managers CASCADE");
  await initSchema();
}

export function mapProject(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    track: row.track,
    planNumber: row.plan_number,
    unitsExisting: row.units_existing,
    unitsPlanned: row.units_planned,
    stage: row.stage,
    reportedStatus: row.reported_status,
    reportedBy: row.reported_by,
    roles: row.roles || [],
    timeline: row.timeline || [],
    notes: row.notes || [],
    sourceUrl: row.source_url,
    lat: row.lat,
    lng: row.lng,
    locationPrecision: row.location_precision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
