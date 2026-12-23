import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { toolError, toolResult, tools } from "./tools/index.js";

export function createProjectsMcpServer() {
  const server = new McpServer({ name: "queue-projects", version: "1.0.0" });

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.inputSchema,
      },
      async (args) => {
        try {
          return toolResult(await tool.execute(args));
        } catch (error) {
          return toolError(error);
        }
      }
    );
  }

  return server;
}

export function createMcpNodeHandler() {
  const handler = createMcpHandler(() => createProjectsMcpServer());
  return toNodeHandler(handler);
}
