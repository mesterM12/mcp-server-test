import { z } from "zod";

export const JsonRpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.unknown().optional()
});

export type JsonRpcRequest = z.infer<typeof JsonRpcRequestSchema>;

export type JsonRpcSuccess = {
  jsonrpc: "2.0";
  id: string | number | null;
  result: unknown;
};

export type JsonRpcFailure = {
  jsonrpc: "2.0";
  id: string | number | null;
  error: {
    code: number;
    message: string;
    data?: unknown;
  };
};

export const ok = (id: string | number | null, result: unknown): JsonRpcSuccess => ({
  jsonrpc: "2.0",
  id,
  result
});

export const fail = (
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): JsonRpcFailure => ({
  jsonrpc: "2.0",
  id,
  error: { code, message, data }
});
