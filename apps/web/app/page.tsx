import { getServerSession } from "next-auth";
import { authOptions } from "../lib/auth";
import { McpConsole } from "../components/McpConsole";

export default async function HomePage() {
  const session = await getServerSession(authOptions);
  const isAuthenticated = Boolean(session?.accessToken);

  return (
    <main>
      <h1>Next.js + Keycloak PKCE MCP Sample</h1>
      <p>
        This sample signs users in with Keycloak and calls the MCP server through Next.js route handlers using the
        user access token.
      </p>

      <section style={{ display: "grid", gap: "0.5rem", marginBottom: "2rem" }}>
        <h2>Session</h2>
        <p>Status: {isAuthenticated ? "authenticated" : "signed out"}</p>
        <div style={{ display: "flex", gap: "0.75rem" }}>
          {!isAuthenticated ? (
            <form action="/api/auth/signin" method="get">
              <button type="submit">Sign in with Keycloak</button>
            </form>
          ) : (
            <>
              <form action="/api/auth/signout" method="get">
                <button type="submit">Sign out</button>
              </form>
              <span>{session?.user?.email ?? session?.user?.name ?? "Signed in user"}</span>
            </>
          )}
        </div>
      </section>

      <McpConsole isAuthenticated={isAuthenticated} />
    </main>
  );
}
