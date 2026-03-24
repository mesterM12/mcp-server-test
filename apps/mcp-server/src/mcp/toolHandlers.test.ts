import { describe, expect, it } from "vitest";
import { FunnyTaskService } from "@repo/core";
import { executeTool, mapToolError } from "./toolHandlers";

describe("MCP tool handlers", () => {
  it("returns deterministic random task output", () => {
    const service = new FunnyTaskService([
      { id: "x", title: "X", difficulty: "easy", completed: false }
    ]);
    const result = executeTool(service, { name: "get_random_funny_task", arguments: {} });
    expect((result.structuredContent as { id: string }).id).toBe("x");
  });

  it("validates complete_funny_task arguments", () => {
    const service = new FunnyTaskService();
    try {
      executeTool(service, { name: "complete_funny_task", arguments: {} });
    } catch (error) {
      const mapped = mapToolError(error);
      expect(mapped.code).toBe(-32602);
      return;
    }
    throw new Error("Expected validation failure");
  });

  it("maps unknown tool to method-not-found style error", () => {
    const service = new FunnyTaskService();
    try {
      executeTool(service, { name: "does_not_exist", arguments: {} });
    } catch (error) {
      const mapped = mapToolError(error);
      expect(mapped.code).toBe(-32601);
      return;
    }
    throw new Error("Expected unknown tool failure");
  });

  it("maps unexpected errors to generic MCP error", () => {
    const mapped = mapToolError(new Error("some random failure"));
    expect(mapped.code).toBe(-32000);
  });
});
