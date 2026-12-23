import * as z from "zod";
import { createReport } from "../reports.js";
import { stageSchema } from "./result.js";

export const createReportTool = {
  name: "create_report",
  description: "Create a saved report from parameters only. Metrics: projectCount, unitsExisting, unitsPlanned. Group by city, stage, or track. Numbers come from SQL.",
  inputSchema: z.object({
    metric: z.enum(["projectCount", "unitsExisting", "unitsPlanned"]).describe("What to measure"),
    groupBy: z.enum(["city", "stage", "track"]).describe("How to group the report"),
    city: z.string().optional().describe("Optional city filter"),
    stage: stageSchema.optional().describe("Optional stage filter"),
    track: z.string().optional().describe("Optional track filter"),
  }),
  execute(args) {
    return createReport(args, "mcp");
  },
};
