import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "../../../../lib/auth";
import { callMcp } from "../../../../lib/mcp";

const BodySchema = z.object({
  name: z.string().min(1),
  arguments: z.unknown().optional()
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.accessToken) {
    return Response.json({ error: "unauthorized", message: "You must sign in first." }, { status: 401 });
  }

  const parsedBody = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) {
    return Response.json(
      { error: "invalid_request", message: "Expected { name: string, arguments?: unknown } body." },
      { status: 400 }
    );
  }

  const { name, arguments: toolArguments } = parsedBody.data;
  const result = await callMcp(
    {
      jsonrpc: "2.0",
      id: "tools-call",
      method: "tools/call",
      params: {
        name,
        arguments: toolArguments
      }
    },
    session.accessToken
  );

  return Response.json(result.payload, { status: result.status });
}
