import { getServerSession } from "next-auth";
import { authOptions } from "../../../../lib/auth";
import { callMcp } from "../../../../lib/mcp";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.accessToken) {
    return Response.json({ error: "unauthorized", message: "You must sign in first." }, { status: 401 });
  }

  const result = await callMcp(
    {
      jsonrpc: "2.0",
      id: "tools-list",
      method: "tools/list"
    },
    session.accessToken
  );

  return Response.json(result.payload, { status: result.status });
}
