"use client";

import { useMemo, useState } from "react";

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

export function McpConsole({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [completeTaskId, setCompleteTaskId] = useState("");
  const [output, setOutput] = useState<string>("No request yet.");
  const [loading, setLoading] = useState(false);

  const disabled = useMemo(() => !isAuthenticated || loading, [isAuthenticated, loading]);

  const listTools = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/mcp/tools", { method: "GET" });
      const payload = (await response.json().catch(() => null)) ?? {};
      setOutput(pretty({ httpStatus: response.status, payload }));
    } catch (error) {
      setOutput(pretty({ error: error instanceof Error ? error.message : "Unknown request error" }));
    } finally {
      setLoading(false);
    }
  };

  const callTool = async (name: string, args?: Record<string, unknown>) => {
    setLoading(true);
    try {
      const response = await fetch("/api/mcp/call", {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          name,
          arguments: args
        })
      });
      const payload = (await response.json().catch(() => null)) ?? {};
      setOutput(pretty({ httpStatus: response.status, payload }));
    } catch (error) {
      setOutput(pretty({ error: error instanceof Error ? error.message : "Unknown request error" }));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section style={{ display: "grid", gap: "0.75rem" }}>
      <h2>MCP Console</h2>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
        <button type="button" onClick={listTools} disabled={disabled}>
          List tools
        </button>
        <button type="button" onClick={() => callTool("get_random_funny_task")} disabled={disabled}>
          get_random_funny_task
        </button>
        <button type="button" onClick={() => callTool("list_funny_tasks")} disabled={disabled}>
          list_funny_tasks
        </button>
      </div>
      <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
        <label htmlFor="task-id-input">complete_funny_task id</label>
        <input
          id="task-id-input"
          value={completeTaskId}
          onChange={(event) => setCompleteTaskId(event.target.value)}
          placeholder="task id"
          style={{ minWidth: "220px" }}
        />
        <button
          type="button"
          onClick={() => callTool("complete_funny_task", { id: completeTaskId })}
          disabled={disabled || completeTaskId.trim().length === 0}
        >
          complete_funny_task
        </button>
      </div>
      {!isAuthenticated ? <p>Sign in to call MCP tools.</p> : null}
      <pre
        style={{
          border: "1px solid #666",
          borderRadius: "0.5rem",
          padding: "1rem",
          overflowX: "auto",
          minHeight: "220px",
          margin: 0
        }}
      >
        {output}
      </pre>
    </section>
  );
}
