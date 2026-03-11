import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const env = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);

const transport = new StdioClientTransport({
  command: "node",
  args: ["dist/src/index.js"],
  cwd: process.cwd(),
  env,
  stderr: "pipe",
});

if (transport.stderr) {
  transport.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
  });
}

const client = new Client(
  { name: "reddit-ads-mcp-smoke", version: "0.1.0" },
  { capabilities: {} },
);

await client.connect(transport);

const tools = await client.listTools();
if (tools.tools.length < 98) {
  throw new Error(`Expected at least 98 tools, got ${tools.tools.length}`);
}

const authStatus = await client.callTool({
  name: "reddit_ads_auth_status",
  arguments: {},
});

console.log("Tool count:", tools.tools.length);
console.log("Auth status:", extractTextPayload(authStatus as any));

const authUrl = await client.callTool({
  name: "reddit_ads_auth_get_authorization_url",
  arguments: {
    state: "smoke-test",
    duration: "permanent",
  },
});

console.log("Authorization URL:", extractTextPayload(authUrl as any));

const timeZones = await client.callTool({
  name: "reddit_ads_list_time_zones",
  arguments: {},
});
console.log("List time zones:", extractTextPayload(timeZones as any));

try {
  const businesses = await client.callTool({
    name: "reddit_ads_list_my_businesses",
    arguments: {},
  });
  console.log("List my businesses:", extractTextPayload(businesses as any));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.log("List my businesses error:", message);
}

await transport.close();

function extractTextPayload(result: {
  content?: Array<{ type: string; text?: string }>;
}): string {
  const firstText = result.content?.find((item) => item.type === "text")?.text;
  return firstText ?? "(no text payload)";
}
