import * as z from "zod";

export const stageSchema = z.enum(["start", "planning", "execution", "completed"]);

export function toolResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
}

export function toolError(error) {
  return {
    isError: true,
    content: [{
      type: "text",
      text: JSON.stringify({
        error: error.code || "ERROR",
        message: error.message,
        project: error.project || undefined,
      }),
    }],
  };
}
