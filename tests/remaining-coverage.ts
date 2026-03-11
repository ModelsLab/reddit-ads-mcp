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

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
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
    { name: "reddit-ads-mcp-remaining-coverage", version: "0.1.0" },
    { capabilities: {} },
  );
  await client.connect(transport);

  const adAccountId = "a2_heqqh2gtnuq4";
  const businessId = "45a65924-c152-4b1a-a1e1-4b8da8f30401";
  const profileId = "t2_182q3y3mtn";
  const now = Date.now();
  const websiteUrl = "https://modelslab.com/";
  const imageUrl = "https://assets.modelslab.ai/attachments/Banner_image_new.webp";
  const feedUrl = "https://example.com/catalog.csv";
  const results: Record<string, unknown> = {};

  results.list_geolocations = await callSafely(client, "reddit_ads_list_geolocations", {
    query: {
      cities_search: "Toronto",
    },
  });

  results.do_geolocation_validations = await callSafely(
    client,
    "reddit_ads_do_geolocation_validations",
    {
      body: {
        data: {
          geolocation_ids: ["US", "US-CA", "CA:6167865"],
        },
      },
    },
  );

  results.list_communities = await callSafely(client, "reddit_ads_list_communities", {
    query: {
      names: "StableDiffusion,artificial",
      "page.size": 10,
    },
  });

  results.search_communities = await callSafely(client, "reddit_ads_search_communities", {
    query: {
      query: "ai art",
      "page.size": 10,
    },
  });

  results.list_communities_suggestions = await callSafely(
    client,
    "reddit_ads_list_communities_suggestions",
    {
      query: {
        website_url: websiteUrl,
        "page.size": 10,
      },
    },
  );

  results.list_keyword_suggestions = await callSafely(
    client,
    "reddit_ads_list_keyword_suggestions",
    {
      body: {
        data: {
          seed_keywords: ["ai image generation", "text to image"],
        },
      },
    },
  );

  results.do_keyword_validations = await callSafely(
    client,
    "reddit_ads_do_keyword_validations",
    {
      body: {
        data: {
          keywords: ["ai image generation", "text to image"],
        },
      },
    },
  );

  results.generate_bid_suggestion = await callSafely(
    client,
    "reddit_ads_generate_bid_suggestion",
    {
      body: {
        data: {
          bid_type: "CPM",
          bid_strategy: "BIDLESS",
          goal_type: "DAILY_SPEND",
          goal_value: 5000000,
          currency: "USD",
          duration: {
            start_time: "2026-03-11T05:00:00Z",
            end_time: "2026-03-18T05:00:00Z",
          },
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
            locations: ["FEED"],
            platforms: ["DESKTOP"],
            suppression_event_types: [],
            view_modes: ["CARD"],
            age_targeting: {},
            languages: null,
            gender: null,
          },
        },
      },
    },
  );

  results.get_channel_planning_reach = await callSafely(
    client,
    "reddit_ads_get_channel_planning_reach",
    {
      query: {
        duration_days: 7,
        geolocation: "US",
        min_age: 18,
        max_age: 34,
        gender: "ALL",
        "page.size": 10,
      },
    },
  );

  const leadGenName = `tmp-mcp-lead-form-${now}`;
  results.create_lead_gen_form = await callSafely(
    client,
    "reddit_ads_create_lead_gen_form",
    {
      path: { ad_account_id: adAccountId },
      body: {
        data: {
          name: leadGenName,
          privacy_link: `${websiteUrl}privacy`,
          prompt: "Fill out this form to learn more about ModelsLab.",
          questions: [
            { type: "EMAIL", required: true },
            { type: "COMPANY", required: false },
          ],
        },
      },
    },
  );

  const leadGenFormId = (results.create_lead_gen_form as any)?.body?.data?.id;
  results.list_lead_gen_forms = await callSafely(client, "reddit_ads_list_lead_gen_forms", {
    path: { ad_account_id: adAccountId },
    query: { "page.size": 25 },
  });
  if (typeof leadGenFormId === "string") {
    results.get_lead_gen_form = await callSafely(client, "reddit_ads_get_lead_gen_form", {
      path: { lead_gen_form_id: leadGenFormId },
    });
  }

  const structuredHeadline = `MCP Structured Post ${now}`;
  results.create_structured_post_creation_job = await callSafely(
    client,
    "reddit_ads_create_structured_post_creation_job",
    {
      path: { profile_id: profileId },
      body: {
        data: {
          allow_comments: false,
          creative: {
            type: "IMAGE",
            headline: structuredHeadline,
            destination: {
              type: "URL",
              url: websiteUrl,
              call_to_action: "Learn More",
            },
            image: {
              media: {
                type: "URL",
                url: imageUrl,
              },
            },
          },
        },
      },
    },
  );

  const postCreationJobId =
    (results.create_structured_post_creation_job as any)?.body?.data?.id;
  if (typeof postCreationJobId === "string") {
    let structuredJob: any;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      structuredJob = await callSafely(
        client,
        "reddit_ads_get_structured_post_creation_job",
        {
          path: { post_creation_job_id: postCreationJobId },
        },
      );
      const status = structuredJob?.body?.data?.status;
      if (status === "SUCCESS" || status === "FAILED") {
        break;
      }
      await sleep(1500);
    }
    results.get_structured_post_creation_job = structuredJob;

    const structuredPostId =
      structuredJob?.body?.data?.post_id ??
      structuredJob?.body?.data?.structured_post_id;

    if (typeof structuredPostId === "string") {
      results.get_structured_post = await callSafely(client, "reddit_ads_get_structured_post", {
        path: { post_id: structuredPostId },
      });
      results.update_structured_post = await callSafely(
        client,
        "reddit_ads_update_structured_post",
        {
          path: { post_id: structuredPostId },
          body: {
            data: {
              allow_comments: true,
            },
          },
        },
      );
    }
  }

  results.list_structured_posts = await callSafely(client, "reddit_ads_list_structured_posts", {
    path: { profile_id: profileId },
    query: { "page.size": 10 },
  });

  const catalogName = `tmp-mcp-remaining-catalog-${now}`;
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
          event_sources: [adAccountId],
        },
      },
    },
  );

  const catalogId = (results.create_product_catalog as any)?.body?.data?.id;
  if (typeof catalogId === "string") {
    const productId = `remaining-product-${now}`;
    results.batch_create_products = await callSafely(
      client,
      "reddit_ads_batch_create_products",
      {
        path: { catalog_id: catalogId },
        body: {
          data: [
            {
              id: productId,
              title: "Remaining Coverage Product",
              description: "Temporary catalog product for remaining MCP coverage.",
              price: "19.99 USD",
              link: websiteUrl,
              image_link: "https://modelslab.com/images/logo-favicon.png",
              availability: "IN_STOCK",
              condition: "new",
              brand: "ModelsLab",
            },
          ],
        },
      },
    );

    results.create_product_set = await callSafely(client, "reddit_ads_create_product_set", {
      path: { catalog_id: catalogId },
      body: {
        data: {
          name: `tmp-mcp-product-set-${now}`,
          filter: "{}",
        },
      },
    });

    const productSetId = (results.create_product_set as any)?.body?.data?.id;
    results.list_product_sets = await callSafely(client, "reddit_ads_list_product_sets", {
      path: { catalog_id: catalogId },
    });
    if (typeof productSetId === "string") {
      results.get_product_set = await callSafely(client, "reddit_ads_get_product_set", {
        path: { product_set_id: productSetId },
      });
      results.update_product_set = await callSafely(client, "reddit_ads_update_product_set", {
        path: { product_set_id: productSetId },
        body: {
          data: {
            name: `tmp-mcp-product-set-${now}-updated`,
            filter: "{}",
          },
        },
      });
      results.list_products_in_product_set = await callSafely(
        client,
        "reddit_ads_list_products_in_product_set",
        {
          path: { product_set_id: productSetId },
          query: {
            ids: [productId],
          },
        },
      );
      results.delete_product_set = await callSafely(client, "reddit_ads_delete_product_set", {
        path: { product_set_id: productSetId },
      });
    }

    results.create_product_feed = await callSafely(client, "reddit_ads_create_product_feed", {
      path: { catalog_id: catalogId },
      body: {
        data: {
          name: `tmp-mcp-feed-${now}`,
          url: feedUrl,
          mode: "REPLACE",
          schedule: {
            is_paused: false,
            interval: "DAILY",
            interval_count: 1,
            hour: 0,
            minute: 0,
            timezone: "America/New_York",
          },
        },
      },
    });

    const feedId = (results.create_product_feed as any)?.body?.data?.id;
    results.list_product_feeds = await callSafely(client, "reddit_ads_list_product_feeds", {
      path: { catalog_id: catalogId },
    });
    if (typeof feedId === "string") {
      results.get_product_feed = await callSafely(client, "reddit_ads_get_product_feed", {
        path: { feed_id: feedId },
      });
      results.update_product_feed = await callSafely(client, "reddit_ads_update_product_feed", {
        path: { feed_id: feedId },
        body: {
          data: {
            name: `tmp-mcp-feed-${now}-updated`,
            url: feedUrl,
            mode: "UPDATE",
            schedule: {
              is_paused: false,
              interval: "WEEKLY",
              interval_count: 1,
              day_of_week: "WEDNESDAY",
              hour: 0,
              minute: 15,
              timezone: "America/New_York",
            },
          },
        },
      });
    }

    for (let attempt = 0; attempt < 6; attempt += 1) {
      results.list_catalog_imports = await callSafely(
        client,
        "reddit_ads_list_catalog_imports",
        {
          path: { catalog_id: catalogId },
          query: { "page.size": 25 },
        },
      );
      if ((results.list_catalog_imports as any)?.body?.data?.length) {
        break;
      }
      await sleep(3000);
    }

    const importId = (results.list_catalog_imports as any)?.body?.data?.[0]?.id;
    if (typeof importId === "string") {
      results.get_catalog_import_report = await callSafely(
        client,
        "reddit_ads_get_catalog_import_report",
        {
          path: { import_id: importId },
        },
      );
      results.list_catalog_import_issues = await callSafely(
        client,
        "reddit_ads_list_catalog_import_issues",
        {
          path: { import_id: importId },
          query: { "page.size": 25 },
        },
      );
    }

    if (typeof feedId === "string") {
      results.delete_product_feed = await callSafely(client, "reddit_ads_delete_product_feed", {
        path: { feed_id: feedId },
      });
    }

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

  const audienceName = `tmp-mcp-delete-audience-${now}`;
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
            external_audience_id: `remaining-aud-${now}`,
            origin_client_id: env.REDDIT_APP_ID,
          },
        },
      },
    },
  );

  const audienceId = (results.create_custom_audience as any)?.body?.data?.id;
  if (typeof audienceId === "string") {
    results.add_custom_audience_users = await callSafely(
      client,
      "reddit_ads_update_custom_audience_users",
      {
        path: { audience_id: audienceId },
        body: {
          data: {
            action_type: "ADD",
            column_order: ["EMAIL_SHA256"],
            user_data: [
              [
                "3656817ab77fd8e0ef77d369fb1006a416f8d5ca45d822f582364225a1457346",
              ],
            ],
          },
        },
      },
    );

    results.remove_custom_audience_users = await callSafely(
      client,
      "reddit_ads_update_custom_audience_users",
      {
        path: { audience_id: audienceId },
        body: {
          data: {
            action_type: "REMOVE",
            column_order: ["EMAIL_SHA256"],
            user_data: [
              [
                "3656817ab77fd8e0ef77d369fb1006a416f8d5ca45d822f582364225a1457346",
              ],
            ],
          },
        },
      },
    );

    results.delete_custom_audience = await callSafely(
      client,
      "reddit_ads_delete_custom_audience",
      {
        path: { audience_id: audienceId },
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
