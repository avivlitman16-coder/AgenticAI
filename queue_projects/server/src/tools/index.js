import { createReportTool } from "./createReport.js";
import { findProjectsTool } from "./findProjects.js";
import { getProjectTool } from "./getProject.js";
import { searchProjectInfoTool } from "./searchProjectInfo.js";
import { updateProjectStageTool } from "./updateProjectStage.js";
import { verifyManagerTool } from "./verifyManager.js";

export { stageSchema, toolError, toolResult } from "./result.js";
export { createReportTool } from "./createReport.js";
export { findProjectsTool } from "./findProjects.js";
export { getProjectTool } from "./getProject.js";
export { searchProjectInfoTool } from "./searchProjectInfo.js";
export { updateProjectStageTool } from "./updateProjectStage.js";
export { verifyManagerTool } from "./verifyManager.js";

export const tools = [
  findProjectsTool,
  getProjectTool,
  searchProjectInfoTool,
  createReportTool,
  verifyManagerTool,
  updateProjectStageTool,
];

export async function runTool(name, args = {}) {
  const tool = tools.find((item) => item.name === name);
  if (!tool) {
    const error = new Error(`Unknown tool: ${name}`);
    error.code = "UNKNOWN_TOOL";
    throw error;
  }
  return tool.execute(args);
}
