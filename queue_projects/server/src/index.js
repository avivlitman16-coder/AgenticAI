import cors from "cors";
import express from "express";
import { chat } from "./agent.js";
import { normalizeLanguage, synthesizeSpeech, transcribeAudio } from "./elevenlabs.js";
import { publicViewer, requireAdmin, requireAuth, requireMcpKey, signSession, signViewerSession, verifyCredentials } from "./auth.js";
import { config } from "./config.js";
import { initSchema, waitForDb, pool } from "./db.js";
import { createMcpNodeHandler } from "./mcp.js";
import { auditSnapshot, createProject, getProject, listProjects, updateProject, updateProjectStage } from "./projects.js";
import { createReport, getReport, listReports } from "./reports.js";
import { seedDatabase } from "../../data/seed.js";

const app = express();
const mcpHandler = createMcpNodeHandler();

app.use(cors({ origin: true }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", async (_req, res, next) => {
  try {
    const audit = await auditSnapshot();
    res.json({ ok: true, ...audit });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const manager = await verifyCredentials(req.body?.phone, req.body?.code);
    res.json({ token: signSession(manager), manager });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/guest", (_req, res) => {
  const viewer = publicViewer();
  res.json({ token: signViewerSession(), manager: viewer });
});

app.get("/api/reports/:id", async (req, res, next) => {
  try {
    res.json(await getReport(req.params.id));
  } catch (error) {
    next(error);
  }
});

app.get("/api/voice/status", (_req, res) => {
  res.json({
    llm: Boolean(config.llmApiKey),
    llmProvider: config.openrouterApiKey ? "openrouter" : config.openaiApiKey ? "openai" : "local",
    stt: Boolean(config.elevenLabsApiKey),
    tts: Boolean(config.elevenLabsApiKey),
  });
});

app.post("/api/voice/transcribe", express.raw({ type: "*/*", limit: "15mb" }), async (req, res, next) => {
  try {
    const result = await transcribeAudio(req.body, req.headers["content-type"] || "audio/webm");
    res.json(result);
  } catch (error) {
    next(error);
  }
});

app.post("/api/voice/speak", async (req, res, next) => {
  try {
    const audio = await synthesizeSpeech(String(req.body?.text || "").trim(), normalizeLanguage(req.body?.language));
    res.setHeader("Content-Type", "audio/mpeg");
    res.send(audio);
  } catch (error) {
    next(error);
  }
});

app.post("/api/agent/chat", async (req, res, next) => {
  try {
    const result = await chat({
      sessionId: req.body?.sessionId,
      message: req.body?.message,
      phone: req.body?.phone,
      code: req.body?.code,
      language: req.body?.language,
      gender: req.body?.gender,
    });
    const safe = { ...result };
    delete safe.managerToken;
    res.json(safe);
  } catch (error) {
    next(error);
  }
});

app.all("/mcp", requireMcpKey, (req, res) => {
  void mcpHandler(req, res, req.body);
});

app.use("/api", requireAuth);

app.get("/api/auth/me", (req, res) => {
  res.json({ user: req.user });
});

app.get("/api/projects", async (req, res, next) => {
  try {
    const projects = await listProjects({
      city: req.query.city,
      stage: req.query.stage,
      q: req.query.q || req.query.text,
    });
    res.json({ total: projects.length, items: projects });
  } catch (error) {
    next(error);
  }
});

app.get("/api/projects/:id", async (req, res, next) => {
  try {
    res.json(await getProject(req.params.id));
  } catch (error) {
    next(error);
  }
});

app.post("/api/projects", requireAdmin, async (req, res, next) => {
  try {
    res.status(201).json(await createProject(req.body || {}));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/projects/:id", requireAdmin, async (req, res, next) => {
  try {
    res.json(await updateProject(req.params.id, req.body || {}));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/projects/:id/stage", requireAdmin, async (req, res, next) => {
  try {
    const project = await updateProjectStage({
      id: req.params.id,
      from: req.body?.from,
      to: req.body?.to,
      manager: req.manager,
      channel: "web",
    });
    res.json(project);
  } catch (error) {
    next(error);
  }
});

app.get("/api/reports", async (_req, res, next) => {
  try {
    res.json(await listReports());
  } catch (error) {
    next(error);
  }
});

app.post("/api/reports", requireAdmin, async (req, res, next) => {
  try {
    res.status(201).json(await createReport(req.body || {}, req.manager?.name || "admin"));
  } catch (error) {
    next(error);
  }
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  res.status(status).json({
    error: err.code || "ERROR",
    message: err.message || "Unexpected error",
    project: err.project || undefined,
  });
});

async function main() {
  await waitForDb();
  await initSchema();
  const count = await pool.query("SELECT COUNT(*)::int AS count FROM projects");
  if (count.rows[0].count === 0) {
    const seeded = await seedDatabase();
    console.log(`Seeded ${seeded.projects} projects and ${seeded.chunks} RAG chunks`);
  }
  app.listen(config.port, () => {
    console.log(`Queue projects server listening on ${config.port}`);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
