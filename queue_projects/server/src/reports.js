import crypto from "node:crypto";
import { pool } from "./db.js";

const METRICS = {
  projectCount: { sql: "COUNT(*)::int", missing: null },
  unitsExisting: { sql: "COALESCE(SUM(units_existing), 0)::int", missing: "units_existing" },
  unitsPlanned: { sql: "COALESCE(SUM(units_planned), 0)::int", missing: "units_planned" },
};

const GROUPS = {
  city: "city",
  stage: "stage",
  track: "COALESCE(track, 'לא ידוע')",
};

function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

export async function createReport(params, createdBy = null) {
  const metric = params.metric;
  const groupBy = params.groupBy;
  if (!METRICS[metric] || !GROUPS[groupBy]) {
    throw httpError(400, "פרמטרי הדוח אינם חוקיים", "VALIDATION");
  }

  const filters = [];
  const values = [];
  if (params.city) {
    values.push(params.city);
    filters.push(`city = $${values.length}`);
  }
  if (params.stage) {
    values.push(params.stage);
    filters.push(`stage = $${values.length}`);
  }
  if (params.track) {
    values.push(params.track);
    filters.push(`track = $${values.length}`);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const metricSql = METRICS[metric];
  const groupSql = GROUPS[groupBy];

  const rowsResult = await pool.query(
    `SELECT ${groupSql} AS key, ${metricSql.sql} AS value
     FROM projects ${where}
     GROUP BY 1
     ORDER BY 1`,
    values
  );

  let missingCount = 0;
  if (metricSql.missing) {
    const missing = await pool.query(
      `SELECT COUNT(*)::int AS count FROM projects ${where ? `${where} AND` : "WHERE"} ${metricSql.missing} IS NULL`,
      values
    );
    missingCount = missing.rows[0].count;
  }

  const id = crypto.randomBytes(12).toString("base64url");
  const rows = rowsResult.rows.map((row) => ({ key: row.key, value: row.value }));
  await pool.query(
    `INSERT INTO reports (id, params, rows, missing_count, created_by)
     VALUES ($1, $2::jsonb, $3::jsonb, $4, $5)`,
    [id, JSON.stringify({ metric, groupBy, city: params.city || null, stage: params.stage || null, track: params.track || null }), JSON.stringify(rows), missingCount, createdBy]
  );
  return getReport(id);
}

export async function getReport(id) {
  const result = await pool.query("SELECT * FROM reports WHERE id = $1", [id]);
  if (!result.rowCount) throw httpError(404, "הדוח לא נמצא", "REPORT_NOT_FOUND");
  const row = result.rows[0];
  return {
    id: row.id,
    params: row.params,
    rows: row.rows,
    missingCount: row.missing_count,
    createdBy: row.created_by,
    createdAt: row.created_at,
    url: `/reports/${row.id}`,
  };
}

export async function listReports() {
  const result = await pool.query("SELECT * FROM reports ORDER BY created_at DESC");
  return result.rows.map((row) => ({
    id: row.id,
    params: row.params,
    rows: row.rows,
    missingCount: row.missing_count,
    createdBy: row.created_by,
    createdAt: row.created_at,
    url: `/reports/${row.id}`,
  }));
}
