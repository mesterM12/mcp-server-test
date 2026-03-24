import { loadEnv } from "./config/env";
import { createApp } from "./lib/createApp";

const env = loadEnv();
const app = createApp(env);

app.listen(env.PORT);

console.log(`MCP server listening on http://localhost:${env.PORT}`);
