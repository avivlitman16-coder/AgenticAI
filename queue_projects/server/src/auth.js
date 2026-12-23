import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import { pool } from "./db.js";

const GENERIC_ERROR = "פרטי ההתחברות שגויים";
const DUMMY_HASH = bcrypt.hashSync("000000", 10);

export function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "");
}

export function hashCode(code) {
  return bcrypt.hashSync(String(code), 10);
}

function publicManager(row) {
  return { id: row.id, phone: row.phone, name: row.name, role: "manager" };
}

export const PERMISSION_DENIED = "אין לך הרשאה לבצע פעולה זו";

async function findManagerByPhone(phone) {
  const normalized = normalizePhone(phone);
  const result = await pool.query("SELECT * FROM managers");
  return result.rows.find((row) => normalizePhone(row.phone) === normalized) || null;
}

function isLocked(manager) {
  return manager?.locked_until && new Date(manager.locked_until) > new Date();
}

async function registerFailure(manager) {
  if (!manager) return;
  const attempts = manager.failed_attempts + 1;
  if (attempts >= 3) {
    await pool.query(
      "UPDATE managers SET failed_attempts = $1, locked_until = NOW() + INTERVAL '15 minutes' WHERE id = $2",
      [attempts, manager.id]
    );
    return;
  }
  await pool.query("UPDATE managers SET failed_attempts = $1 WHERE id = $2", [attempts, manager.id]);
}

async function clearFailures(managerId) {
  await pool.query("UPDATE managers SET failed_attempts = 0, locked_until = NULL WHERE id = $1", [managerId]);
}

export function looksLikeManagerCode(value) {
  return /^\d{6}$/.test(String(value || "").replace(/[\s-]/g, ""));
}

export function containsManagerCode(value) {
  const text = String(value || "");
  if (looksLikeManagerCode(text)) return true;
  return /(?<!\d)\d(?:[\s-]?\d){5}(?![\s-]?\d)/.test(text);
}

export function redactManagerCodes(value) {
  return String(value || "").replace(/(?<!\d)\d(?:[\s-]?\d){5}(?![\s-]?\d)/g, "******");
}

function authFailed() {
  const error = new Error(GENERIC_ERROR);
  error.status = 401;
  error.code = "AUTH_FAILED";
  return error;
}

export async function verifyCredentials(phone, code) {
  const manager = await findManagerByPhone(phone);
  const submitted = String(code || "");
  if (manager && isLocked(manager)) {
    const error = new Error("הטלפון נעול");
    error.status = 401;
    error.code = "LOCKED";
    throw error;
  }

  const hash = manager?.code_hash || DUMMY_HASH;
  const matches = bcrypt.compareSync(submitted || "000000", hash);
  const ok = Boolean(manager) && /^\d{6}$/.test(submitted) && matches;
  if (!ok) {
    await registerFailure(manager);
    throw authFailed();
  }

  await clearFailures(manager.id);
  return publicManager(manager);
}

export function signSession(manager) {
  return jwt.sign(
    { sub: manager.id, phone: manager.phone, name: manager.name, role: "manager" },
    config.jwtSecret,
    { expiresIn: "12h" }
  );
}

export function signViewerSession() {
  return jwt.sign(
    { sub: "viewer", name: "משתמש רגיל", role: "viewer" },
    config.jwtSecret,
    { expiresIn: "12h" }
  );
}

export function publicViewer() {
  return { id: null, name: "משתמש רגיל", role: "viewer" };
}

export function signManagerToken(manager) {
  return jwt.sign(
    { sub: manager.id, phone: manager.phone, name: manager.name, purpose: "voice-update" },
    config.jwtSecret,
    { expiresIn: "10m" }
  );
}

export function readBearer(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) return header.slice(7);
  return null;
}

export function requireAuth(req, _res, next) {
  try {
    const token = readBearer(req);
    if (!token) {
      const error = new Error("נדרשת התחברות");
      error.status = 401;
      throw error;
    }
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.purpose === "voice-update") {
      const error = new Error("נדרשת התחברות");
      error.status = 401;
      throw error;
    }
    req.user = {
      id: payload.role === "viewer" ? null : payload.sub,
      phone: payload.phone,
      name: payload.name,
      role: payload.role || "manager",
    };
    req.manager = req.user;
    next();
  } catch (error) {
    error.status = error.status || 401;
    error.message = error.status === 401 ? "נדרשת התחברות" : error.message;
    next(error);
  }
}

export function requireAdmin(req, _res, next) {
  if (req.user?.role !== "manager") {
    const error = new Error(PERMISSION_DENIED);
    error.status = 403;
    error.code = "FORBIDDEN";
    next(error);
    return;
  }
  next();
}

export function verifyManagerToken(token) {
  if (!token) {
    const error = new Error("נדרש זיהוי מנהל");
    error.code = "NOT_VERIFIED";
    error.status = 401;
    throw error;
  }
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.purpose !== "voice-update" || !payload.sub) {
      throw new Error("invalid");
    }
    return { id: payload.sub, phone: payload.phone, name: payload.name };
  } catch {
    const error = new Error("נדרש זיהוי מנהל");
    error.code = "NOT_VERIFIED";
    error.status = 401;
    throw error;
  }
}

export function requireMcpKey(req, res, next) {
  const header = req.headers.authorization || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7) : "";
  const apiKey = req.headers["x-mcp-key"] || bearer;
  if (apiKey !== config.mcpApiKey) {
    res.status(401).json({ error: "MCP_UNAUTHORIZED", message: "חסר מפתח גישה לשרת MCP" });
    return;
  }
  next();
}
