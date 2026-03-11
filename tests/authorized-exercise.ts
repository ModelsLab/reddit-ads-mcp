import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

type ToolResult = {
  content?: Array<{ type: string; text?: string }>;
  isError?: boolean;
};

function loadDotEnv(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), ".env");
  const env: Record<string, string> = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );

  if (!fs.existsSync(envPath)) {
    return env;
  }

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) {
      continue;
    }
    const index = line.indexOf("=");
    if (index === -1) {
      continue;
    }
    env[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }

  return env;
}

function parseText(result: ToolResult): any {
  const text = result.content?.find((item) => item.type === "text")?.text;
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<any> {
  return parseText(
    (await client.callTool({
      name,
      arguments: args,
    })) as ToolResult,
  );
}

async function main() {
  const env = loadDotEnv();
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
    { name: "reddit-ads-mcp-authorized-exercise", version: "0.1.0" },
    { capabilities: {} },
  );

  await client.connect(transport);

  const adAccountId = "a2_heqqh2gtnuq4";
  const pixelId = "a2_heqqh2gtnuq4";
  const tempName = `tmp-mcp-saved-audience-${Date.now()}`;

  const results: Record<string, unknown> = {};

  results.report = await callTool(client, "reddit_ads_get_a_report", {
    path: { ad_account_id: adAccountId },
    query: { "page.size": 25 },
    body: {
      data: {
        starts_at: "2025-07-28T00:00:00Z",
        ends_at: "2026-03-10T23:00:00Z",
        fields: ["IMPRESSIONS", "CLICKS", "SPEND"],
        breakdowns: ["DATE"],
      },
    },
  });

  results.ad_account_history = await callTool(
    client,
    "reddit_ads_get_ad_account_history",
    {
      path: { ad_account_id: adAccountId },
      body: {
        data: {
          start_time: "2025-07-28T00:00:00Z",
          end_time: "2026-03-10T23:00:00Z",
        },
      },
    },
  );

  results.last_fired_at = await callTool(client, "reddit_ads_get_last_fired_at", {
    path: { pixel_id: pixelId },
  });

  results.conversion_post = await callTool(
    client,
    "reddit_ads_post_conversion_events",
    {
      path: { pixel_id: pixelId },
      body: {
        data: {
          events: [
            {
              event_at: Date.now(),
              action_source: "WEBSITE",
              event_source_url: "https://modelslab.com/pricing",
              type: {
                tracking_type: "PAGE_VISIT",
              },
              metadata: {
                conversion_id: `mcp-${Date.now()}`,
              },
              user: {
                ip_address: "203.0.113.10",
                user_agent: "reddit-ads-mcp-test/0.1",
              },
            },
          ],
        },
      },
    },
  );

  results.create_saved_audience = await callTool(
    client,
    "reddit_ads_create_saved_audience",
    {
      path: { ad_account_id: adAccountId },
      body: {
        data: {
          name: tempName,
          type: "REDDIT_AUDIENCE",
          targeting: {
            communities: ["StableDiffusion"],
            excluded_communities: [],
            custom_audience_ids: [],
            excluded_custom_audience_ids: [],
            geolocations: ["US"],
            excluded_geolocations: [],
            interests: [],
            keywords: [],
            excluded_keywords: [],
            devices: [],
            carriers: [],
            suppression_event_types: [],
            age_targeting: {},
            languages: null,
            gender: null,
            expand_targeting: false,
          },
        },
      },
    },
  );

  const createSavedAudiencePayload = results.create_saved_audience as any;
  const savedAudienceId =
    createSavedAudiencePayload?.body?.data?.id ??
    createSavedAudiencePayload?.body?.data?.saved_audience?.id;

  if (typeof savedAudienceId === "string") {
    results.get_saved_audience = await callTool(client, "reddit_ads_get_saved_audience", {
      path: { saved_audience_id: savedAudienceId },
    });

    results.update_saved_audience = await callTool(
      client,
      "reddit_ads_update_saved_audience",
      {
        path: { saved_audience_id: savedAudienceId },
        body: {
          data: {
            name: `${tempName}-updated`,
          },
        },
      },
    );
  }

  console.log(JSON.stringify(results, null, 2));
  await transport.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
