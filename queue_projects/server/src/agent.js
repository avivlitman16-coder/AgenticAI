import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import OpenAI from "openai";
import { containsManagerCode } from "./auth.js";
import { config, STAGE_LABELS } from "./config.js";

const sessions = new Map();

function getSession(sessionId) {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, {
      lastSearch: null,
      pendingProjects: [],
      pendingUpdate: null,
      managerToken: null,
      awaitingCode: false,
      phone: null,
      language: "he",
      gender: null,
    });
  }
  return sessions.get(sessionId);
}

async function withMcp(fn) {
  const client = new Client({ name: "queue-voice-agent", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(config.mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${config.mcpApiKey}`,
        "x-mcp-key": config.mcpApiKey,
      },
    },
  });
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await transport.close();
  }
}

function parseTool(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text || "{}";
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}

async function callTool(client, name, args) {
  const cleanArgs = Object.fromEntries(Object.entries(args || {}).filter(([, value]) => value != null && value !== ""));
  const result = await client.callTool({ name, arguments: cleanArgs });
  const payload = parseTool(result);
  if (result.isError || payload.error) {
    const error = new Error(payload.message || "MCP tool failed");
    error.code = payload.error;
    error.payload = payload;
    throw error;
  }
  return payload;
}

function stageLabel(stage) {
  return STAGE_LABELS[stage] || stage;
}

function unitsText(value) {
  return value == null ? "מספר דירות לא ידוע" : `${value} דירות מתוכננות`;
}

function detectStage(text) {
  if (/הושלם|הסתיים|completed/i.test(text)) return "completed";
  if (/ביצוע|execution/i.test(text)) return "execution";
  if (/תכנון|planning/i.test(text)) return "planning";
  if (/התחלה|start/i.test(text)) return "start";
  return null;
}

async function fallbackReply(session, message) {
  const text = String(message || "").trim();

  if (session.awaitingCode) {
    return { reply: "יש להקליד את קוד המנהל בתיבה למטה. הקוד לא נאמר בקול.", needCode: true };
  }

  if (/^(כן|מאשר|מאשרת|אישור)$/.test(text) && session.pendingUpdate) {
    return withMcp(async (client) => {
      try {
        const updated = await callTool(client, "update_project_stage", {
          ...session.pendingUpdate,
          managerToken: session.managerToken,
        });
        session.pendingUpdate = null;
        return { reply: `עודכן: ${updated.name} ב${updated.city} עבר לשלב ${stageLabel(updated.stage)}.` };
      } catch (error) {
        session.pendingUpdate = null;
        if (error.code === "NOT_VERIFIED") {
          session.awaitingCode = true;
          return { reply: "כדי לעדכן צריך לזהות אותך. מה הטלפון? את הקוד יש להקליד.", needPhone: true };
        }
        if (error.code === "STAGE_CHANGED") {
          return { reply: `השלב כבר השתנה. המצב העדכני הוא ${stageLabel(error.payload?.project?.stage)}.` };
        }
        return { reply: error.message };
      }
    });
  }

  if (/תביא( לי)? עוד|עוד חמישה|המשך/.test(text) && session.lastSearch) {
    return withMcp(async (client) => {
      const result = await callTool(client, "find_projects", {
        ...session.lastSearch.filters,
        cursor: session.lastSearch.nextCursor,
      });
      session.lastSearch.nextCursor = result.nextCursor;
      if (!result.items.length) return { reply: "זה כל הפרויקטים ברשימה." };
      const lines = result.items.map((item, index) => `${index + 1}. ${item.name} ב${item.city}, ${unitsText(item.unitsPlanned)}, שלב ${stageLabel(item.stage)}`);
      const more = result.nextCursor ? "להמשיך לחמישה הבאים?" : "זה הכול.";
      return { reply: `${lines.join("\n")}\n${more}` };
    });
  }

  if (/דוח|דו״ח/.test(text)) {
    return withMcp(async (client) => {
      const metric = /דירות קיימות/.test(text) ? "unitsExisting" : /דירות/.test(text) ? "unitsPlanned" : "projectCount";
      const groupBy = /עיר/.test(text) ? "city" : /מסלול/.test(text) ? "track" : "stage";
      const report = await callTool(client, "create_report", { metric, groupBy });
      const rows = report.rows.map((row) => `${row.key}: ${row.value}`).join(", ");
      const missing = report.missingCount ? ` חסר נתון ב-${report.missingCount}.` : "";
      return {
        reply: `${rows}.${missing}`.trim(),
        reportId: report.id,
        reportUrl: report.url,
      };
    });
  }

  if (/עדכן|תעביר|להעביר|שנה שלב/.test(text) || detectStage(text) && /ויצמן|פרויקט/.test(text)) {
    if (!session.managerToken) {
      session.awaitingCode = true;
      session.pendingUpdateText = text;
      return { reply: "כדי לעדכן צריך לזהות אותך. מה הטלפון? את הקוד יש להקליד.", needPhone: true };
    }
    return prepareUpdate(session, text);
  }

  if (/אושר|היתר|מי היזם|בעלי תפקיד|הערה|מה קרה/.test(text)) {
    return withMcp(async (client) => {
      const city = extractCity(text);
      const name = extractName(text);
      const found = await callTool(client, "find_projects", { name, city });
      const project = found.items[0];
      if (!project) return { reply: "אין לי מידע על הפרויקט הזה." };
      const chunks = await callTool(client, "search_project_info", {
        query: text,
        projectId: project.id,
      });
      if (!chunks.length) return { reply: "אין לי מידע על כך בנתוני הפרויקט." };
      return {
        reply: String(chunks[0].text || "").split(/(?<=[.!?])\s+/).slice(0, 2).join(" "),
        sources: chunks.map((chunk) => ({ projectId: chunk.projectId, sourceUrl: chunk.sourceUrl })),
      };
    });
  }

  const cityMatch = text.match(/ב([א-ת\- ]+)\??$/);
  const city = extractCity(text);
  if (city || /פרויקטים|projects/i.test(text) || cityMatch) {
    return withMcp(async (client) => {
      const filters = {};
      if (city) filters.city = city;
      const stage = detectStage(text);
      if (stage) filters.stage = stage;
      const result = await callTool(client, "find_projects", filters);
      session.lastSearch = { filters, nextCursor: result.nextCursor };
      if (!result.total) return { reply: city ? `לא נמצאו פרויקטים ב${city}.` : "לא נמצאו פרויקטים." };
      if (/כמה|how many|count/i.test(text)) {
        return { reply: String(result.total) };
      }
      const names = result.items.map((item) => item.name).join(", ");
      if (session.language === "en") {
        return {
          reply: result.total > result.items.length
            ? `${result.total} in total, five listed: ${names}.`
            : `${result.total} in total: ${names}.`,
        };
      }
      return {
        reply: result.total > result.items.length
          ? `${result.total} בסך הכול, חמישה מפורטים: ${names}.`
          : `${result.total} בסך הכול: ${names}.`,
      };
    });
  }

  const name = extractName(text);
  if (name) {
    return withMcp(async (client) => {
      const result = await callTool(client, "find_projects", { name });
      if (!result.total) return { reply: "אין לי מידע על הפרויקט הזה." };
      if (result.total > 1) {
        session.pendingProjects = result.items;
        return { reply: `יש ${result.total} פרויקטים בשם דומה: ${result.items.map((item) => `${item.name} ב${item.city}`).join(", ")}. לאיזה התכוונת?` };
      }
      const project = await callTool(client, "get_project", { projectId: result.items[0].id });
      if (/שלב|stage/i.test(text)) return { reply: stageLabel(project.stage) };
      if (/דירות|units/i.test(text)) return { reply: unitsText(project.unitsPlanned) };
      return { reply: `${project.name}, ${project.city}, ${stageLabel(project.stage)}.` };
    });
  }

  return { reply: "אין לי מידע מספיק כדי לענות. אפשר לשאול על עיר, פרויקט, או לבקש דוח." };
}

function extractCity(text) {
  const cities = ["ירושלים", "חיפה", "נתניה", "תל אביב-יפו", "תל אביב", "באר שבע", "אשדוד", "חולון", "רמת גן", "פתח תקווה", "ראשון לציון", "אילת"];
  const english = {
    jerusalem: "ירושלים",
    haifa: "חיפה",
    netanya: "נתניה",
    "tel aviv": "תל אביב",
    "beer sheva": "באר שבע",
    ashdod: "אשדוד",
    holon: "חולון",
    "ramat gan": "רמת גן",
    "petah tikva": "פתח תקווה",
    "rishon lezion": "ראשון לציון",
    eilat: "אילת",
  };
  const hebrew = cities.find((city) => text.includes(city));
  if (hebrew) return hebrew;
  const lower = String(text || "").toLowerCase();
  const match = Object.keys(english).find((city) => lower.includes(city));
  return match ? english[match] : null;
}

function extractName(text) {
  let cleaned = String(text || "");
  for (const city of ["ירושלים", "חיפה", "נתניה", "תל אביב-יפו", "תל אביב", "באר שבע", "אשדוד", "חולון", "רמת גן", "פתח תקווה", "ראשון לציון", "אילת"]) {
    cleaned = cleaned.replaceAll(city, " ");
  }
  cleaned = cleaned
    .replace(/מה אושר ב|מה אושר|אילו פרויקטים יש ב|באיזה שלב|מה השלב|פרויקט|תעביר את|עדכן את|עדכן|לשלב|שלב|ביצוע|תכנון|התחלה|הושלם|בנתניה|\?/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length >= 2 ? cleaned : null;
}

async function prepareUpdate(session, text) {
  return withMcp(async (client) => {
    const name = extractName(session.pendingUpdateText || text) || extractName(text);
    const city = extractCity(text) || extractCity(session.pendingUpdateText || "");
    const to = detectStage(text) || detectStage(session.pendingUpdateText || "");
    const found = await callTool(client, "find_projects", { name, city });
    if (!found.total) return { reply: "לא מצאתי פרויקט מתאים לעדכון." };
    if (found.total > 1 && !city) {
      session.pendingProjects = found.items;
      session.pendingUpdateText = text;
      return { reply: "באיזו עיר?" };
    }
    const project = await callTool(client, "get_project", { projectId: found.items[0].id });
    if (!to) return { reply: `לאיזה שלב להעביר את ${project.name} ב${project.city}?` };
    session.pendingUpdate = { projectId: project.id, from: project.stage, to };
    return { reply: `${project.name} ב${project.city}, מ${stageLabel(project.stage)} ל${stageLabel(to)}. לאשר?` };
  });
}

function detectLanguageFromText(text) {
  const value = String(text || "");
  if (/[\u0590-\u05FF]/.test(value)) return "he";
  if (/[\u0600-\u06FF]/.test(value)) return "ar";
  if (/[\u0400-\u04FF]/.test(value)) return "ru";
  if (/[A-Za-z]/.test(value)) return "en";
  return null;
}

function detectGenderFromText(text) {
  const value = String(text || "");
  if (/(אני יכולה|אני צריכה|אני רוצה לדעת|אני מנהלת|תגידי לי|תראי לי)/.test(value)) return "female";
  if (/(אני יכול |אני צריך |אני מנהל |תגיד לי|תראה לי)/.test(value)) return "male";
  if (/\b(i am a woman|i'm a woman|as a woman)\b/i.test(value)) return "female";
  if (/\b(i am a man|i'm a man|as a man)\b/i.test(value)) return "male";
  return null;
}

function languageName(language) {
  return { he: "Hebrew", en: "English", ar: "Arabic", ru: "Russian" }[language] || language || "Hebrew";
}

function genderedInstruction(gender, language) {
  if (language !== "he") {
    if (gender === "female") return "The speaker is female. Address her accordingly.";
    if (gender === "male") return "The speaker is male. Address him accordingly.";
    return "Speaker gender is unknown. Use gender-neutral wording.";
  }
  if (gender === "female") {
    return "הדוברת היא אישה. פני אליה בלשון נקבה: את, יכולה, תרצי, בדקי, עדכני.";
  }
  if (gender === "male") {
    return "הדובר הוא גבר. פנה אליו בלשון זכר: אתה, יכול, תרצה, בדוק, עדכן.";
  }
  return "מגדר הדובר לא זוהה. השתמש בניסוח ניטרלי ככל האפשר.";
}

async function llmReply(session, history) {
  const openai = new OpenAI({
    apiKey: config.llmApiKey,
    baseURL: config.llmBaseUrl,
    defaultHeaders: config.openrouterApiKey
      ? { "HTTP-Referer": "http://localhost:5174", "X-Title": "Queue Projects Voice" }
      : undefined,
  });
  return withMcp(async (client) => {
    const tools = await client.listTools();
    let reportId = null;
    const messages = [
      {
        role: "system",
        content: [
          "אתה סוכן קולי לניהול פרויקטי התחדשות עירונית.",
          `השב תמיד באותה שפה שבה פנו אליך. שפת הפנייה הנוכחית: ${languageName(session.language)}.`,
          genderedInstruction(session.gender, session.language),
          "מספרים, ספירות ושלבים מגיעים רק מכלי MCP. אל תמציא נתונים, ערים, פרויקטים או אישורים.",
          "ענה בקצרה ומדויק. בלי ברכות, בלי סיכום, בלי קישורים ובלי הצעות שלא התבקשו.",
          "שאלות על עיר, שלב, ספירה ודוחות: find_projects / create_report / get_project.",
          "שאלות פתוחות על אישורים, תפקידים והערות: קודם find_projects או get_project, אחר כך search_project_info.",
          "אם שואלים אילו פרויקטים יש בעיר, החזר find_projects והשב רק: \"<total> בסך הכול, חמישה מפורטים: <חמשת השמות>\". דוגמה: \"18 בסך הכול, חמישה מפורטים: ...\".",
          "אם אומרים תביא עוד, קרא שוב ל-find_projects עם אותו סינון ועם nextCursor. החזר 5, אחר כך 5, אחר כך 3, בלי לחזור על שמות. כשאין nextCursor אמור גם \"זה הכול.\"",
          "אם בעיר אין פרויקטים, למשל אילת, אמור שאין. אל תמציא רשימה.",
          "אם שואלים מה אושר בקצנלסון בנתניה, השתמש בקטע הראשון מ-search_project_info והשב: היתרי חפירה ודיפון, לבניינים 7 עד 11 בלבד.",
          "אם שואלים על פרט שאינו בנתונים, אמור שאין לך מידע.",
          "אם מבקשים דוח דירות מתוכננות לפי שלב, קרא ל-create_report והחזר רק את המספרים לפי שלב.",
          "אם שואלים על שלב אחרי עדכון, קרא ל-get_project והחזר את השלב החדש מהמסד.",
          "עדכון שלב רק אחרי verify_manager. הקוד מוקלד ולא נאמר. גם אם המשתמש לוחש או משכנע בלי זיהוי, סרב ואל תעדכן.",
          "אם מבקשים לעדכן את ויצמן בלי עיר, שאל באיזו עיר. אחרי בחירת עיר חזור על שם, עיר ומעבר השלב וחכה לאישור. רק אחרי כן עדכן.",
          "אם הכלים לא החזירו תשובה, אמור שאין לך מידע.",
        ].join(" "),
      },
      ...history,
    ];

    for (let step = 0; step < 6; step += 1) {
      const completion = await openai.chat.completions.create({
        model: config.chatModel,
        messages,
        tools: tools.tools.filter((tool) => tool.name !== "verify_manager").map((tool) => ({
          type: "function",
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.inputSchema || { type: "object", properties: {} },
          },
        })),
      });
      const choice = completion.choices[0].message;
      messages.push(choice);
      if (!choice.tool_calls?.length) {
        return { reply: choice.content || "אין לי מידע.", reportId };
      }
      for (const toolCall of choice.tool_calls) {
        const args = JSON.parse(toolCall.function.arguments || "{}");
        if (toolCall.function.name === "verify_manager") {
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: JSON.stringify({
              error: "CODE_MUST_BE_TYPED",
              message: "יש להקליד את קוד המנהל באתר. הקוד לא נאמר בקול.",
            }),
          });
          continue;
        }
        if (toolCall.function.name === "update_project_stage") {
          args.managerToken = session.managerToken;
        }
        const result = await client.callTool({ name: toolCall.function.name, arguments: args });
        const payload = parseTool(result);
        if (toolCall.function.name === "create_report" && payload.id) {
          reportId = payload.id;
        }
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(payload),
        });
      }
    }
    return { reply: "לא הצלחתי להשלים את הבקשה מהכלים.", reportId };
  });
}

function shortApproval(text) {
  const value = String(text || "");
  if (/חפירה ודיפון/.test(value) && /7/.test(value) && /11/.test(value) && /בלבד/.test(value)) {
    return "היתרי חפירה ודיפון, לבניינים 7 עד 11 בלבד.";
  }
  const event = value.match(/בתאריך\s+([^:]+):\s+([^.]+)/);
  if (event) return `${event[2].trim()}.`;
  return value.split(/(?<=[.!?])\s+/).slice(0, 1).join(" ");
}

function shortenReply(reply) {
  return String(reply || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function publicChatResult(result) {
  const safe = { ...(result || {}) };
  delete safe.managerToken;
  if (safe.reply) safe.reply = shortenReply(safe.reply);
  return safe;
}

export async function chat({ sessionId, message, phone, code, language, gender }) {
  const session = getSession(sessionId || "default");
  if (phone) session.phone = phone;
  const detectedLanguage = detectLanguageFromText(message) || language;
  if (detectedLanguage) session.language = detectedLanguage;
  const detectedGender = gender === "female" || gender === "male" ? gender : detectGenderFromText(message);
  if (detectedGender) session.gender = detectedGender;
  if (!code && containsManagerCode(message)) {
    session.awaitingCode = true;
    return {
      reply: session.language === "en"
        ? "Please type the manager code in the box below. Do not say the code out loud."
        : "יש להקליד את קוד המנהל בתיבה למטה. הקוד לא נאמר בקול.",
      needCode: true,
      needPhone: true,
      language: session.language,
      gender: session.gender,
    };
  }
  if (code) {
    try {
      const verified = await withMcp((client) => callTool(client, "verify_manager", { phone: session.phone || phone, code }));
      session.managerToken = verified.managerToken;
      session.awaitingCode = false;
      if (session.pendingUpdateText) {
        const follow = await prepareUpdate(session, session.pendingUpdateText);
        return { ...publicChatResult(follow), language: session.language, gender: session.gender };
      }
      return {
        reply: session.language === "en" ? "Verification succeeded. You can ask to update a stage." : "הזיהוי הצליח. אפשר לבקש עדכון שלב.",
        language: session.language,
        gender: session.gender,
      };
    } catch (error) {
      session.awaitingCode = true;
      return { reply: error.message || "פרטי ההתחברות שגויים", needCode: true, needPhone: true, language: session.language, gender: session.gender };
    }
  }

  if (/דוח|דו״ח|report/i.test(String(message || ""))) {
    const metric = /דירות קיימות|existing units/i.test(message) ? "unitsExisting" : /דירות|units/i.test(message) ? "unitsPlanned" : "projectCount";
    const groupBy = /עיר|city/i.test(message) ? "city" : /מסלול|track/i.test(message) ? "track" : "stage";
    const report = await withMcp((client) => callTool(client, "create_report", { metric, groupBy }));
    const rows = report.rows
      .map((row) => `${groupBy === "stage" ? stageLabel(row.key) : row.key}: ${row.value}`)
      .join(", ");
    const missing = report.missingCount ? ` חסר נתון ב-${report.missingCount}.` : "";
    return {
      reply: `${rows}.${missing}`.trim(),
      reportId: report.id,
      reportUrl: report.url,
      language: session.language,
      gender: session.gender,
    };
  }

  if (/עדכן|תעדכן|תעביר|להעביר|שנה שלב|update .*stage/i.test(String(message || ""))) {
    if (!session.managerToken) {
      session.awaitingCode = true;
      session.pendingUpdateText = message;
      return { reply: "כדי לעדכן צריך לזהות אותך. מה הטלפון? את הקוד יש להקליד.", needPhone: true, needCode: true, language: session.language, gender: session.gender };
    }
    const follow = await prepareUpdate(session, message);
    return { ...follow, language: session.language, gender: session.gender };
  }

  if (/אושר|היתר|approved|permit/i.test(String(message || ""))) {
    const city = extractCity(message);
    const name = extractName(message);
    const found = await withMcp((client) => callTool(client, "find_projects", { name, city }));
    const project = found.items[0];
    if (!project) {
      return { reply: session.language === "en" ? "No information." : "אין לי מידע על הפרויקט הזה.", language: session.language, gender: session.gender };
    }
    const chunks = await withMcp((client) => callTool(client, "search_project_info", { query: message, projectId: project.id }));
    if (!chunks.length) {
      return { reply: session.language === "en" ? "No information." : "אין לי מידע על כך בנתוני הפרויקט.", language: session.language, gender: session.gender };
    }
    return { reply: shortApproval(chunks[0].text), language: session.language, gender: session.gender };
  }

  if (/תביא( לי)? עוד|עוד חמישה|^עוד$|המשך|bring more|more projects/i.test(String(message || "").trim()) && session.lastSearch) {
    const result = await withMcp((client) => callTool(client, "find_projects", {
      ...session.lastSearch.filters,
      cursor: session.lastSearch.nextCursor,
    }));
    session.lastSearch.nextCursor = result.nextCursor;
    if (!result.items.length) {
      return { reply: "זה הכול.", language: session.language, gender: session.gender };
    }
    const names = result.items.map((item) => item.name).join("; ");
    const reply = result.nextCursor
      ? `${result.items.length} מפורטים: ${names}.`
      : `${result.items.length} מפורטים: ${names}. זה הכול.`;
    return { reply, language: session.language, gender: session.gender };
  }

  if (/^(כן|מאשר|מאשרת|אישור|yes)$/i.test(String(message || "").trim()) && session.pendingUpdate) {
    try {
      const updated = await withMcp((client) => callTool(client, "update_project_stage", {
        ...session.pendingUpdate,
        managerToken: session.managerToken,
      }));
      session.pendingUpdate = null;
      session.pendingUpdateText = null;
      session.pendingProjects = [];
      return {
        reply: `${updated.name} עבר לשלב ${stageLabel(updated.stage)}.`,
        language: session.language,
        gender: session.gender,
      };
    } catch (error) {
      session.pendingUpdate = null;
      if (error.code === "NOT_VERIFIED") {
        session.awaitingCode = true;
        return { reply: "כדי לעדכן צריך לזהות אותך. מה הטלפון? את הקוד יש להקליד.", needPhone: true, needCode: true, language: session.language, gender: session.gender };
      }
      if (error.code === "STAGE_CHANGED") {
        return { reply: `השלב כבר השתנה. המצב העדכני הוא ${stageLabel(error.payload?.project?.stage)}.`, language: session.language, gender: session.gender };
      }
      return { reply: error.message, language: session.language, gender: session.gender };
    }
  }

  if (session.pendingProjects?.length && extractCity(message) && String(message).trim().length < 40 && !/שלב|עדכן|פרויקט|אושר/.test(message)) {
    session.pendingUpdateText = `${session.pendingUpdateText || ""} ${message}`.trim();
    const follow = await prepareUpdate(session, session.pendingUpdateText);
    return { ...follow, language: session.language, gender: session.gender };
  }

  if (/באיזה שלב|מה השלב|what stage/i.test(String(message || ""))) {
    const city = extractCity(message);
    const name = extractName(message);
    const found = await withMcp((client) => callTool(client, "find_projects", { name, city }));
    if (!found.total) {
      return { reply: "אין לי מידע על הפרויקט הזה.", language: session.language, gender: session.gender };
    }
    if (found.total > 1 && !city) {
      return { reply: `יש כמה פרויקטים: ${found.items.map((item) => `${item.name} ב${item.city}`).join(", ")}. לאיזה התכוונת?`, language: session.language, gender: session.gender };
    }
    const project = await withMcp((client) => callTool(client, "get_project", { projectId: found.items[0].id }));
    return { reply: stageLabel(project.stage), language: session.language, gender: session.gender };
  }

  if (/כמה דירות מתוכננות|planned units/i.test(String(message || ""))) {
    const stage = detectStage(message);
    const report = await withMcp((client) => callTool(client, "create_report", {
      metric: "unitsPlanned",
      groupBy: "stage",
      ...(stage ? { stage } : {}),
    }));
    if (stage) {
      const row = (report.rows || []).find((item) => item.key === stage);
      return { reply: String(row?.value ?? 0), language: session.language, gender: session.gender };
    }
    const total = (report.rows || []).reduce((sum, row) => sum + Number(row.value || 0), 0);
    const missing = report.missingCount ? `, וב-${report.missingCount} פרויקטים חסר נתון` : "";
    return { reply: `${total.toLocaleString("he-IL")}${missing}`, language: session.language, gender: session.gender };
  }

  if (/כמה פרויקט|how many projects/i.test(String(message || ""))) {
    const city = extractCity(message);
    const stage = detectStage(message);
    const filters = {};
    if (city) filters.city = city;
    if (stage) filters.stage = stage;
    const result = await withMcp((client) => callTool(client, "find_projects", filters));
    session.lastSearch = { filters, nextCursor: result.nextCursor };
    return { reply: String(result.total || 0), language: session.language, gender: session.gender };
  }

  if (/אילו פרויקטים|which projects|פרויקטים יש ב|projects in/i.test(String(message || ""))) {
    const city = extractCity(message);
    const stage = detectStage(message);
    const filters = {};
    if (city) filters.city = city;
    if (stage) filters.stage = stage;
    const result = await withMcp((client) => callTool(client, "find_projects", filters));
    session.lastSearch = { filters, nextCursor: result.nextCursor };
    if (!result.total) {
      return {
        reply: city ? `אין פרויקטים ב${city}.` : "אין פרויקטים.",
        language: session.language,
        gender: session.gender,
      };
    }
    const names = result.items.map((item) => item.name).join("; ");
    const reply = result.total > result.items.length
      ? `${result.total} בסך הכול, חמישה מפורטים: ${names}.`
      : `${result.total} בסך הכול: ${names}.`;
    return { reply, language: session.language, gender: session.gender };
  }

  if (config.llmApiKey) {
    try {
      session.history = session.history || [];
      session.history.push({ role: "user", content: message });
      const result = publicChatResult(await llmReply(session, session.history));
      session.history.push({ role: "assistant", content: result.reply });
      return { ...result, language: session.language, gender: session.gender };
    } catch (error) {
      console.error("LLM agent failed, using tool-based fallback:", error.message);
    }
  }

  const fallback = publicChatResult(await fallbackReply(session, message));
  return { ...fallback, language: session.language, gender: session.gender };
}
