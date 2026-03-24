import { CompleteTaskInputSchema, FunnyTaskService, TaskNotFoundError } from "@repo/core";
import { z } from "zod";

export const ToolCallParamsSchema = z.object({
  name: z.string(),
  arguments: z.unknown().optional()
});

export type ToolCallParams = z.infer<typeof ToolCallParamsSchema>;

export const MCP_TOOLS = [
  {
    name: "get_random_funny_task",
    description: "Returns the next randomly hilarious fake task",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "list_funny_tasks",
    description: "Lists all fake funny tasks",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "complete_funny_task",
    description: "Marks one fake funny task as completed",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false
    }
  }
] as const;

const wrapResult = (data: unknown) => ({
  content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  structuredContent: data
});

export const executeTool = (service: FunnyTaskService, rawParams: unknown) => {
  const params = ToolCallParamsSchema.parse(rawParams);

  switch (params.name) {
    case "get_random_funny_task":
      return wrapResult(service.getRandomTask());
    case "list_funny_tasks":
      return wrapResult({ tasks: service.listTasks() });
    case "complete_funny_task": {
      const parsedArgs = CompleteTaskInputSchema.parse(params.arguments ?? {});
      return wrapResult(service.completeTask(parsedArgs));
    }
    default:
      throw new Error(`Unknown tool: ${params.name}`);
  }
};

export const mapToolError = (error: unknown): { code: number; message: string } => {
  if (error instanceof z.ZodError) {
    return { code: -32602, message: `Invalid tool arguments: ${error.issues.map((i) => i.message).join(", ")}` };
  }

  if (error instanceof TaskNotFoundError) {
    return { code: -32004, message: error.message };
  }

  if (error instanceof Error && error.message.startsWith("Unknown tool:")) {
    return { code: -32601, message: error.message };
  }

  return { code: -32000, message: "Internal MCP tool error" };
};
