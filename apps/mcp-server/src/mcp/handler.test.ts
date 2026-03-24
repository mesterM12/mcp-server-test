import { describe, expect, it } from "vitest";
import { FunnyTaskService } from "@repo/core";
import { createMcpRequestHandler } from "./handler";

describe("createMcpRequestHandler", () => {
  it("handles initialize", () => {
    const handler = createMcpRequestHandler(new FunnyTaskService());
    const result = handler({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }) as { result: unknown };
    expect(result.result).toBeTruthy();
  });

  it("lists tools", () => {
    const handler = createMcpRequestHandler(new FunnyTaskService());
    const result = handler({ jsonrpc: "2.0", id: 1, method: "tools/list" }) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(result.result.tools.length).toBeGreaterThan(0);
  });

  it("returns method not found for unknown method", () => {
    const handler = createMcpRequestHandler(new FunnyTaskService());
    const result = handler({ jsonrpc: "2.0", id: 1, method: "unknown/method" }) as {
      error: { code: number };
    };
    expect(result.error.code).toBe(-32601);
  });

  it("returns parse error for invalid request body", () => {
    const handler = createMcpRequestHandler(new FunnyTaskService());
    const result = handler({ not: "jsonrpc" }) as { error: { code: number } };
    expect(result.error.code).toBe(-32700);
  });

  it("returns invalid params on bad initialize params", () => {
    const handler = createMcpRequestHandler(new FunnyTaskService());
    const result = handler({ jsonrpc: "2.0", id: 1, method: "initialize", params: { clientInfo: 123 } }) as {
      error: { code: number };
    };
    expect(result.error.code).toBe(-32602);
  });

  it("maps tool call validation errors", () => {
    const handler = createMcpRequestHandler(new FunnyTaskService());
    const result = handler({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "complete_funny_task", arguments: {} }
    }) as { error: { code: number } };
    expect(result.error.code).toBe(-32602);
  });
});
