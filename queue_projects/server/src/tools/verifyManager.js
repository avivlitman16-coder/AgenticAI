import * as z from "zod";
import { signManagerToken, verifyCredentials } from "../auth.js";

export const verifyManagerTool = {
  name: "verify_manager",
  description: "Verify a manager with phone and a 6-digit code typed by the user. Returns a 10-minute manager token.",
  inputSchema: z.object({
    phone: z.string().describe("Manager phone number"),
    code: z.string().describe("6-digit manager code. Never speak or log this value."),
  }),
  async execute({ phone, code }) {
    const manager = await verifyCredentials(phone, code);
    return {
      managerToken: signManagerToken(manager),
      expiresInMinutes: 10,
      manager: { name: manager.name },
    };
  },
};
