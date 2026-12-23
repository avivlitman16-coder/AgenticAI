import * as z from "zod";
import { verifyManagerToken } from "../auth.js";
import { updateProjectStage } from "../projects.js";
import { stageSchema } from "./result.js";

export const updateProjectStageTool = {
  name: "update_project_stage",
  description: "Update a project stage. Requires the previous stage and a manager token from verify_manager. Fails with NOT_VERIFIED, STAGE_CHANGED, or PROJECT_NOT_FOUND.",
  inputSchema: z.object({
    projectId: z.string().describe("Project id"),
    from: stageSchema.describe("Expected current stage"),
    to: stageSchema.describe("New stage"),
    managerToken: z.string().optional().describe("Temporary token from verify_manager"),
  }),
  async execute({ projectId, from, to, managerToken }) {
    const manager = verifyManagerToken(managerToken);
    if (!manager?.id) {
      const error = new Error("נדרש זיהוי מנהל");
      error.code = "NOT_VERIFIED";
      error.status = 401;
      throw error;
    }
    const project = await updateProjectStage({
      id: projectId,
      from,
      to,
      manager,
      channel: "voice",
    });
    return { id: project.id, stage: project.stage, name: project.name, city: project.city };
  },
};
