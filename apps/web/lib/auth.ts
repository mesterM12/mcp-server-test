import type { NextAuthOptions } from "next-auth";
import KeycloakProvider from "next-auth/providers/keycloak";

const keycloakIssuer = process.env.KEYCLOAK_ISSUER ?? "http://localhost:8080/realms/mcp-local";
const keycloakClientId = process.env.KEYCLOAK_CLIENT_ID ?? "mcp-local-client";

export const authOptions: NextAuthOptions = {
  providers: [
    KeycloakProvider({
      issuer: keycloakIssuer,
      clientId: keycloakClientId,
      clientSecret: process.env.KEYCLOAK_CLIENT_SECRET ?? "",
      authorization: {
        params: {
          scope: "openid profile email mcp:tools"
        }
      },
      client: {
        token_endpoint_auth_method: process.env.KEYCLOAK_CLIENT_SECRET ? "client_secret_basic" : "none"
      },
      checks: ["pkce", "state"]
    })
  ],
  session: {
    strategy: "jwt"
  },
  callbacks: {
    async jwt({ token, account }) {
      if (account?.access_token) {
        token.accessToken = account.access_token;
      }
      if (typeof account?.expires_at === "number") {
        token.accessTokenExpiresAt = account.expires_at * 1000;
      }
      return token;
    },
    async session({ session, token }) {
      session.accessToken = typeof token.accessToken === "string" ? token.accessToken : undefined;
      session.accessTokenExpiresAt =
        typeof token.accessTokenExpiresAt === "number" ? token.accessTokenExpiresAt : undefined;
      return session;
    }
  }
};
