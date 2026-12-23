import * as z from "zod";
import { getProject } from "../projects.js";

export const getProjectTool = {
  name: "get_project",
  description: "Get full details of one project by id, including the live stage from the database.",
  inputSchema: z.object({
    projectId: z.string().describe("Project id, for example IL-L0"),
  }),
  execute({ projectId }) {
    return getProject(projectId);
  },
};
