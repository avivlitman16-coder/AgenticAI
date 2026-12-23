import { pool } from "./db.js";
import { createEmbeddings, toVectorLiteral } from "./embeddings.js";

const embeddings = createEmbeddings();

function tokens(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1);
}

function overlap(a, b) {
  const setB = new Set(tokens(b));
  return tokens(a).filter((token) => setB.has(token)).length;
}

export function buildChunks(project) {
  const chunks = [];
  const header = [
    `פרויקט ${project.name} בעיר ${project.city}`,
    project.track ? `מסלול: ${project.track}` : null,
    project.planNumber ? `מספר תוכנית: ${project.planNumber}` : null,
    project.unitsExisting != null ? `דירות קיימות: ${project.unitsExisting}` : "דירות קיימות: לא ידוע",
    project.unitsPlanned != null ? `דירות מתוכננות: ${project.unitsPlanned}` : "דירות מתוכננות: חסר נתון",
    project.reportedStatus ? `סטטוס שדווח במקור: ${project.reportedStatus}` : null,
    project.reportedBy ? `מקור הדיווח: ${project.reportedBy}` : null,
  ]
    .filter(Boolean)
    .join(". ");

  chunks.push({ chunkType: "overview", content: header });

  if (project.roles?.length) {
    const rolesText = project.roles.map((role) => `${role.role}: ${role.name}`).join("; ");
    chunks.push({
      chunkType: "roles",
      content: `בעלי תפקידים בפרויקט ${project.name} (${project.city}): ${rolesText}`,
    });
  }

  const notes = [...(project.notes || [])];
  const usedNotes = new Set();

  for (const event of project.timeline || []) {
    const related = [];
    notes.forEach((note, index) => {
      if (overlap(event.event, note) >= 1 || /היתר|אישור|חפירה|דיפון/.test(note) && /היתר|אישור|חפירה|דיפון/.test(event.event)) {
        related.push(note);
        usedNotes.add(index);
      }
    });
    const noteText = related.length ? ` הערות מסייגות: ${related.join(" ")}` : "";
    chunks.push({
      chunkType: "timeline",
      content: `אירוע בפרויקט ${project.name} (${project.city}) בתאריך ${event.date}: ${event.event}.${noteText}`,
    });
  }

  notes.forEach((note, index) => {
    if (usedNotes.has(index)) return;
    chunks.push({
      chunkType: "note",
      content: `הערה לפרויקט ${project.name} (${project.city}): ${note}`,
    });
  });

  return chunks;
}

export async function reindexProject(project) {
  await pool.query("DELETE FROM project_chunks WHERE project_id = $1", [project.id]);
  const chunks = buildChunks(project);
  if (!chunks.length) return 0;
  const vectors = await embeddings.embedDocuments(chunks.map((chunk) => chunk.content));
  for (let i = 0; i < chunks.length; i += 1) {
    await pool.query(
      `INSERT INTO project_chunks (project_id, city, source_url, chunk_type, content, embedding)
       VALUES ($1, $2, $3, $4, $5, $6::vector)`,
      [project.id, project.city, project.sourceUrl, chunks[i].chunkType, chunks[i].content, toVectorLiteral(vectors[i])]
    );
  }
  return chunks.length;
}

export async function reindexAll(projects) {
  let total = 0;
  for (const project of projects) {
    total += await reindexProject(project);
  }
  return total;
}

function lexicalScore(query, content) {
  const queryTokens = tokens(query);
  if (!queryTokens.length) return 0;
  const contentTokens = new Set(tokens(content));
  const hits = queryTokens.filter((token) => contentTokens.has(token) || content.includes(token)).length;
  return hits / queryTokens.length;
}

export async function searchProjectInfo({ query, projectId, city, topK = 4 }) {
  const vector = await embeddings.embedQuery(query);
  const params = [toVectorLiteral(vector)];
  const filters = [];
  if (projectId) {
    params.push(projectId);
    filters.push(`project_id = $${params.length}`);
  }
  if (city) {
    params.push(city);
    filters.push(`city = $${params.length}`);
  }
  const candidateLimit = projectId || city ? 24 : 40;
  params.push(candidateLimit);
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const result = await pool.query(
    `SELECT project_id, city, source_url, chunk_type, content,
            1 - (embedding <=> $1::vector) AS score
     FROM project_chunks
     ${where}
     ORDER BY embedding <=> $1::vector
     LIMIT $${params.length}`,
    params
  );
  return result.rows
    .map((row) => {
      const vectorScore = Number(row.score);
      const keywordScore = lexicalScore(query, row.content);
      return {
        projectId: row.project_id,
        city: row.city,
        sourceUrl: row.source_url,
        chunkType: row.chunk_type,
        text: row.content,
        score: vectorScore * 0.35 + keywordScore * 0.65,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
