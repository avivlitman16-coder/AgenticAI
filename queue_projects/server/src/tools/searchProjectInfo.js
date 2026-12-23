import * as z from "zod";
import { searchProjectInfo } from "../rag.js";

export const searchProjectInfoTool = {
  name: "search_project_info",
  description: "Search project roles, timeline events, and notes. Filter by projectId or city. Results include project id and source URL.",
  inputSchema: z.object({
    query: z.string().describe("Question or keywords to search in project text"),
    projectId: z.string().optional().describe("Limit search to one project id"),
    city: z.string().optional().describe("Limit search to one city"),
  }),
  execute({ query, projectId, city }) {
    return searchProjectInfo({ query, projectId, city, topK: 4 });
  },
};
