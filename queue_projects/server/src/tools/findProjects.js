import * as z from "zod";
import { findProjects } from "../projects.js";
import { stageSchema } from "./result.js";

export const findProjectsTool = {
  name: "find_projects",
  description: "Find urban renewal projects by city, stage, name, or free text. Returns at most 5 items, the total count, and a cursor for the next page.",
  inputSchema: z.object({
    city: z.string().optional().describe("City name, for example ירושלים"),
    stage: stageSchema.optional().describe("Project stage: start, planning, execution, completed"),
    name: z.string().optional().describe("Project name or partial name"),
    q: z.string().optional().describe("Free-text search across name, city, track, plan number, and reported status"),
    cursor: z.string().optional().describe("Cursor from the previous page, for example 5"),
  }),
  execute(args) {
    return findProjects(args);
  },
};
