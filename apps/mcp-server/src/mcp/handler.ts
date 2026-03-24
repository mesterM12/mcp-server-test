import { FunnyTaskService } from "@repo/core";
import { z } from "zod";
import { executeTool, mapToolError, MCP_TOOLS } from "./toolHandlers";
import { fail, JsonRpcRequestSchema, ok } from "./protocol";

const InitializeParamsSchema = z.object({
  protocolVersion: z.string().optional(),
  clientInfo: z.object({ name: z.string().optional(), version: z.string().optional() }).optional()
});

export const createMcpRequestHandler = (service: FunnyTaskService) => {
  return (body: unknown) => {
    const parsed = JsonRpcRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(null, -32700, "Invalid JSON-RPC request body", parsed.error.flatten());
    }

    const request = parsed.data;
    const id = request.id ?? null;

    try {
      switch (request.method) {
        case "initialize": {
          InitializeParamsSchema.parse(request.params ?? {});
          return ok(id, {
            protocolVersion: "2024-11-05",
            capabilities: { tools: { listChanged: false } },
            serverInfo: {
              name: "funny-keycloak-mcp-server",
              version: "0.1.0"
            }
          });
        }
        case "ping":
          return ok(id, {});
        case "tools/list":
          return ok(id, { tools: MCP_TOOLS });
        case "tools/call": {
          try {
            const result = executeTool(service, request.params ?? {});
            return ok(id, result);
          } catch (error) {
            const mapped = mapToolError(error);
            return fail(id, mapped.code, mapped.message);
          }
        }
        default:
          return fail(id, -32601, `Method not found: ${request.method}`);
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        return fail(id, -32602, "Invalid params", error.flatten());
      }
      return fail(id, -32000, error instanceof Error ? error.message : "Unknown MCP server error");
    }
  };
};
