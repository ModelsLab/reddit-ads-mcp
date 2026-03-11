import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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

async function callSafely(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<any> {
  try {
    return await callTool(client, name, args);
  } catch (error) {
    return error instanceof Error ? { message: error.message } : { message: String(error) };
  }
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
    { name: "reddit-ads-mcp-full-write-flows", version: "0.1.0" },
    { capabilities: {} },
  );
  await client.connect(transport);

  const adAccountId = "a2_heqqh2gtnuq4";
  const businessId = "45a65924-c152-4b1a-a1e1-4b8da8f30401";
  const pixelId = "a2_heqqh2gtnuq4";
  const profileId = "t2_182q3y3mtn";
  const now = Date.now();

  const results: Record<string, unknown> = {};

  const campaignName = `tmp-mcp-campaign-${now}`;
  results.create_campaign = await callSafely(client, "reddit_ads_create_campaign", {
    path: { ad_account_id: adAccountId },
    body: {
      data: {
        name: campaignName,
        configured_status: "PAUSED",
        objective: "IMPRESSIONS",
      },
    },
  });

  const campaignId = (results.create_campaign as any)?.body?.data?.id;
  if (typeof campaignId === "string") {
    results.get_campaign = await callSafely(client, "reddit_ads_get_campaign", {
      path: { campaign_id: campaignId },
    });
    results.update_campaign = await callSafely(client, "reddit_ads_update_campaign", {
      path: { campaign_id: campaignId },
      body: {
        data: {
          name: `${campaignName}-updated`,
          configured_status: "PAUSED",
        },
      },
    });

    const adGroupName = `tmp-mcp-adgroup-${now}`;
    results.create_ad_group = await callSafely(client, "reddit_ads_create_ad_group", {
      path: { ad_account_id: adAccountId },
      body: {
        data: {
          campaign_id: campaignId,
          name: adGroupName,
          configured_status: "PAUSED",
          bid_type: "CPM",
          bid_strategy: "BIDLESS",
          goal_type: "DAILY_SPEND",
          goal_value: 5000000,
          start_time: "2026-03-11T05:00:00Z",
          end_time: "2026-03-18T05:00:00Z",
          targeting: {
            communities: ["StableDiffusion"],
            custom_audience_ids: [],
            devices: [],
            excluded_communities: [],
            excluded_custom_audience_ids: [],
            excluded_geolocations: [],
            excluded_keywords: [],
            expand_targeting: false,
            geolocations: ["US"],
            interests: [],
            keywords: [],
            carriers: [],
            suppression_event_types: [],
            age_targeting: {},
            languages: null,
            gender: null,
          },
        },
      },
    });

    const adGroupId = (results.create_ad_group as any)?.body?.data?.id;
    if (typeof adGroupId === "string") {
      results.get_ad_group = await callSafely(client, "reddit_ads_get_ad_group", {
        path: { ad_group_id: adGroupId },
      });
      results.update_ad_group = await callSafely(client, "reddit_ads_update_ad_group", {
        path: { ad_group_id: adGroupId },
        body: {
          data: {
            name: `${adGroupName}-updated`,
            configured_status: "PAUSED",
          },
        },
      });

      const postName = `tmp-mcp-post-${now}`;
      results.create_post = await callSafely(client, "reddit_ads_create_post", {
        path: { profile_id: profileId },
        body: {
          data: {
            type: "TEXT",
            headline: postName,
            body: "Temporary post created by MCP validation.",
            allow_comments: false,
          },
        },
      });

      const postId = (results.create_post as any)?.body?.data?.id;
      if (typeof postId === "string") {
        const adName = `tmp-mcp-ad-${now}`;
        results.create_ad = await callSafely(client, "reddit_ads_create_ad", {
          path: { ad_account_id: adAccountId },
          body: {
            data: {
              ad_group_id: adGroupId,
              configured_status: "PAUSED",
              name: adName,
              post_id: postId,
            },
          },
        });

        const adId = (results.create_ad as any)?.body?.data?.id;
        if (typeof adId === "string") {
          results.get_ad = await callSafely(client, "reddit_ads_get_ad", {
            path: { ad_id: adId },
          });
          results.update_ad = await callSafely(client, "reddit_ads_update_ad", {
            path: { ad_id: adId },
            body: {
              data: {
                name: `${adName}-updated`,
                configured_status: "PAUSED",
              },
            },
          });
        }
      }
    }
  }

  const catalogName = `tmp-mcp-catalog-${now}`;
  results.create_product_catalog = await callSafely(
    client,
    "reddit_ads_create_product_catalog",
    {
      path: { business_id: businessId },
      body: {
        data: {
          name: catalogName,
          default_language: "en",
          default_currency: "USD",
          event_sources: [pixelId],
        },
      },
    },
  );

  const catalogId = (results.create_product_catalog as any)?.body?.data?.id;
  if (typeof catalogId === "string") {
    results.get_product_catalog = await callSafely(
      client,
      "reddit_ads_get_product_catalog",
      {
        path: { catalog_id: catalogId },
      },
    );
    results.update_product_catalog = await callSafely(
      client,
      "reddit_ads_update_product_catalog",
      {
        path: { catalog_id: catalogId },
        body: {
          data: {
            name: `${catalogName}-updated`,
            event_sources: [pixelId],
          },
        },
      },
    );

    const productId = `tmp-product-${now}`;
    results.batch_create_products = await callSafely(
      client,
      "reddit_ads_batch_create_products",
      {
        path: { catalog_id: catalogId },
        body: {
          data: [
            {
              id: productId,
              title: "Temporary MCP Product",
              description: "Temporary MCP validation product",
              price: "10.00 USD",
              link: "https://modelslab.com/",
              image_link: "https://modelslab.com/favicon.ico",
              availability: "IN_STOCK",
              condition: "new",
              brand: "ModelsLab",
            },
          ],
        },
      },
    );

    results.list_products_in_product_catalog = await callSafely(
      client,
      "reddit_ads_list_products_in_product_catalog",
      {
        path: { catalog_id: catalogId },
        query: {
          ids: [productId],
        },
      },
    );

    results.batch_delete_products = await callSafely(
      client,
      "reddit_ads_batch_delete_products",
      {
        path: { catalog_id: catalogId },
        body: {
          data: [productId],
        },
      },
    );

    results.delete_product_catalog = await callSafely(
      client,
      "reddit_ads_delete_product_catalog",
      {
        path: { catalog_id: catalogId },
      },
    );
  }

  const audienceName = `tmp-mcp-customer-list-${now}`;
  results.create_custom_audience = await callSafely(
    client,
    "reddit_ads_create_custom_audience",
    {
      path: { ad_account_id: adAccountId },
      body: {
        data: {
          name: audienceName,
          type: "CUSTOMER_LIST",
          customer_list_config: {
            origin: "OTHER",
            external_audience_id: `tmp-ext-${now}`,
            origin_client_id: env.REDDIT_APP_ID,
          },
        },
      },
    },
  );

  const audienceId = (results.create_custom_audience as any)?.body?.data?.id;
  if (typeof audienceId === "string") {
    results.get_custom_audience = await callSafely(
      client,
      "reddit_ads_get_custom_audience",
      {
        path: { audience_id: audienceId },
      },
    );

    const emailHash = crypto
      .createHash("sha256")
      .update("mcp-test-user@modelslab.com")
      .digest("hex");

    results.update_custom_audience_users = await callSafely(
      client,
      "reddit_ads_update_custom_audience_users",
      {
        path: { audience_id: audienceId },
        body: {
          data: {
            action_type: "ADD",
            column_order: ["EMAIL_SHA256"],
            user_data: [[emailHash]],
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
