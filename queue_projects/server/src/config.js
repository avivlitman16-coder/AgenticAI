import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config();

const embeddingProvider = (process.env.EMBEDDING_PROVIDER || (process.env.OPENAI_API_KEY && !String(process.env.OPENAI_API_KEY).startsWith("sk-or-") ? "openai" : "local")).toLowerCase();
const openrouterApiKey = process.env.OPENROUTER_API_KEY || (String(process.env.OPENAI_API_KEY || "").startsWith("sk-or-") ? process.env.OPENAI_API_KEY : "");
const openaiApiKey = process.env.OPENAI_API_KEY && !String(process.env.OPENAI_API_KEY).startsWith("sk-or-") ? process.env.OPENAI_API_KEY : "";

export const config = {
  port: Number(process.env.PORT || 3002),
  databaseUrl: process.env.DATABASE_URL || "postgres://queue:queue@localhost:5434/queue_projects",
  jwtSecret: process.env.JWT_SECRET || "change-me-in-local-env",
  mcpApiKey: process.env.MCP_API_KEY || "dev-mcp-key",
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  voiceOrigin: process.env.VOICE_ORIGIN || "http://localhost:5174",
  managerPhone: process.env.MANAGER_PHONE || "050-0000001",
  managerCode: process.env.MANAGER_CODE || "123456",
  managerName: process.env.MANAGER_NAME || "מנהל בדיקה",
  dataFile: path.resolve(__dirname, "../../data/projects_1.json"),
  embeddingProvider,
  embeddingModel: process.env.EMBEDDING_MODEL || "text-embedding-3-small",
  embeddingDim: Number(process.env.EMBEDDING_DIM || (embeddingProvider === "openai" ? 1536 : 384)),
  openaiApiKey,
  openrouterApiKey,
  llmApiKey: openrouterApiKey || openaiApiKey,
  llmBaseUrl: openrouterApiKey ? "https://openrouter.ai/api/v1" : undefined,
  chatModel: openrouterApiKey
    ? (process.env.OPENROUTER_CHAT_MODEL || (String(process.env.OPENAI_CHAT_MODEL || "").includes("/") ? process.env.OPENAI_CHAT_MODEL : `openai/${process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini"}`))
    : (process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini"),
  elevenLabsApiKey: process.env.ELEVENLABS_API_KEY || "",
  elevenLabsVoiceId: process.env.ELEVENLABS_VOICE_ID || "JBFqnCBsd6RMkjVDRZzb",
  elevenLabsTtsModel: process.env.ELEVENLABS_TTS_MODEL || "eleven_v4",
  elevenLabsSttModel: process.env.ELEVENLABS_STT_MODEL || "scribe_v3",
  mcpUrl: process.env.MCP_URL || `http://127.0.0.1:${Number(process.env.PORT || 3002)}/mcp`,
};

export const STAGES = ["start", "planning", "execution", "completed"];
export const STAGE_LABELS = {
  start: "התחלה",
  planning: "תכנון",
  execution: "ביצוע",
  completed: "הושלם",
};
