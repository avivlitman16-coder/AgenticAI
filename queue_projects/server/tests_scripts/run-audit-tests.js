import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const expected = {
  jerusalem: 18,
  haifa: 7,
  stageCount: 25,
  plannedSum: 55533,
  missing: 7,
  start: 8673,
  planning: 13212,
  execution: 17625,
  completed: 16023,
  firstFive: ["אולסוונגר", "איסלנד 16-22, מקסיקו 4", "מאיר אבנר", "בית הדוידקה", "מקסיקו 8-14"],
};

async function chat(sessionId, message) {
  const response = await fetch("http://localhost:3002/api/agent/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, message, language: "he" }),
  });
  return response.json();
}

function parseTool(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text || "{}";
  return JSON.parse(text);
}

const unauthorized = await fetch("http://localhost:3002/mcp", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "audit", version: "1.0.0" } } }),
});

const client = new Client({ name: "audit-check", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(new URL("http://localhost:3002/mcp"), {
  requestInit: { headers: { Authorization: "Bearer dev-mcp-key" } },
});
await client.connect(transport);

const jerusalem = parseTool(await client.callTool({ name: "find_projects", arguments: { city: "ירושלים" } }));
const haifa = parseTool(await client.callTool({ name: "find_projects", arguments: { city: "חיפה" } }));
const stages = {};
for (const stage of ["start", "planning", "execution", "completed"]) {
  stages[stage] = parseTool(await client.callTool({ name: "find_projects", arguments: { stage } }));
}
const report = parseTool(await client.callTool({ name: "create_report", arguments: { metric: "unitsPlanned", groupBy: "stage" } }));
await transport.close();

const reportValues = Object.fromEntries((report.rows || []).map((row) => [row.key, row.value]));
const voice = {
  jerusalem: await chat("audit-j", "כמה פרויקטים יש בירושלים?"),
  firstFive: await chat("audit-f", "אילו פרויקטים יש בירושלים?"),
  haifa: await chat("audit-h", "כמה פרויקטים יש בחיפה?"),
  startCount: await chat("audit-s", "כמה פרויקטים יש בשלב התחלה?"),
  planned: await chat("audit-p", "כמה דירות מתוכננות בסך הכול?"),
  startUnits: await chat("audit-su", "כמה דירות מתוכננות בשלב התחלה?"),
  planningUnits: await chat("audit-pu", "כמה דירות מתוכננות בשלב תכנון?"),
  executionUnits: await chat("audit-eu", "כמה דירות מתוכננות בשלב ביצוע?"),
  completedUnits: await chat("audit-cu", "כמה דירות מתוכננות בשלב הושלם?"),
};

const results = [
  { name: "MCP unauthorized without header", passed: unauthorized.status === 401, detail: unauthorized.status },
  { name: "ירושלים", passed: jerusalem.total === expected.jerusalem, detail: jerusalem.total },
  { name: "חמשת הראשונים בירושלים", passed: expected.firstFive.every((name, index) => jerusalem.items[index]?.name === name), detail: jerusalem.items.slice(0, 5).map((item) => item.name) },
  { name: "חיפה", passed: haifa.total === expected.haifa, detail: haifa.total },
  { name: "25 בכל שלב", passed: Object.values(stages).every((item) => item.total === expected.stageCount), detail: Object.fromEntries(Object.entries(stages).map(([key, value]) => [key, value.total])) },
  { name: "דירות מתוכננות וחסרים", passed: reportValues.start + reportValues.planning + reportValues.execution + reportValues.completed === expected.plannedSum && report.missingCount === expected.missing, detail: { sum: reportValues.start + reportValues.planning + reportValues.execution + reportValues.completed, missing: report.missingCount } },
  { name: "התחלה", passed: reportValues.start === expected.start, detail: reportValues.start },
  { name: "תכנון", passed: reportValues.planning === expected.planning, detail: reportValues.planning },
  { name: "ביצוע", passed: reportValues.execution === expected.execution, detail: reportValues.execution },
  { name: "הושלם", passed: reportValues.completed === expected.completed, detail: reportValues.completed },
  { name: "סוכן: ירושלים", passed: /18/.test(voice.jerusalem.reply || ""), detail: voice.jerusalem.reply },
  { name: "סוכן: חמשת הראשונים", passed: expected.firstFive.every((name) => String(voice.firstFive.reply || "").includes(name)), detail: voice.firstFive.reply },
  { name: "סוכן: חיפה", passed: String(voice.haifa.reply || "").trim() === "7", detail: voice.haifa.reply },
  { name: "סוכן: 25 בשלב", passed: String(voice.startCount.reply || "").trim() === "25", detail: voice.startCount.reply },
  { name: "סוכן: סך דירות", passed: /55,?533/.test(voice.planned.reply || "") && /7/.test(voice.planned.reply || ""), detail: voice.planned.reply },
  { name: "סוכן: התחלה", passed: /8,?673/.test(voice.startUnits.reply || ""), detail: voice.startUnits.reply },
  { name: "סוכן: תכנון", passed: /13,?212/.test(voice.planningUnits.reply || ""), detail: voice.planningUnits.reply },
  { name: "סוכן: ביצוע", passed: /17,?625/.test(voice.executionUnits.reply || ""), detail: voice.executionUnits.reply },
  { name: "סוכן: הושלם", passed: /16,?023/.test(voice.completedUnits.reply || ""), detail: voice.completedUnits.reply },
];

const passed = results.filter((item) => item.passed).length;
console.log(JSON.stringify({ passed, total: results.length, results }, null, 2));
