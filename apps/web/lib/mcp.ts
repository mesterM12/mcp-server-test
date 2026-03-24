type JsonRpcRequest = {
  jsonrpc: "2.0";
  id: string | number;
  method: string;
  params?: unknown;
};

const endpoint = () => {
  const baseUrl = (process.env.MCP_SERVER_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${baseUrl}/mcp`;
};

export const callMcp = async (request: JsonRpcRequest, accessToken: string) => {
  const response = await fetch(endpoint(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify(request),
    cache: "no-store"
  });

  const payload = await response.json().catch(() => null);
  return { status: response.status, payload };
};
