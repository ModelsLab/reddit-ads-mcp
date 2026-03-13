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

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.trim().startsWith("#")) {
      continue;
    }
    const index = line.indexOf("=");
    if (index === -1) {
      continue;
    }
    const key = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim();
    env[key] = value;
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
    { name: "reddit-ads-mcp-discovery", version: "0.1.0" },
    { capabilities: {} },
  );

  await client.connect(transport);

  const findings: Record<string, unknown> = {};

  findings.auth_status = parseText(
    (await client.callTool({
      name: "reddit_ads_auth_status",
      arguments: {},
    })) as ToolResult,
  );

  const businesses = parseText(
    (await client.callTool({
      name: "reddit_ads_list_my_businesses",
      arguments: {},
    })) as ToolResult,
  );
  findings.businesses = businesses;

  const businessRows = Array.isArray(businesses?.body?.data)
    ? businesses.body.data
    : [];

  const businessDetails: Array<Record<string, unknown>> = [];

  for (const business of businessRows) {
    const businessId = business?.id;
    if (typeof businessId !== "string") {
      continue;
    }

    const row: Record<string, unknown> = {
      business_id: businessId,
      business_name: business?.name ?? null,
    };

    row.get_business = parseText(
      (await client.callTool({
        name: "reddit_ads_get_business",
        arguments: {
          path: {
            business_id: businessId,
          },
        },
      })) as ToolResult,
    );

    row.list_ad_accounts = parseText(
      (await client.callTool({
        name: "reddit_ads_list_ad_accounts_by_business",
        arguments: {
          path: {
            business_id: businessId,
          },
        },
      })) as ToolResult,
    );

    row.query_ad_accounts = parseText(
      (await client.callTool({
        name: "reddit_ads_query_ad_accounts",
        arguments: {
          path: {
            business_id: businessId,
          },
          query: {
            "page.size": 25,
          },
          body: {
            data: {},
          },
        },
      })) as ToolResult,
    );

    row.list_profiles = parseText(
      (await client.callTool({
        name: "reddit_ads_list_profiles_by_business",
        arguments: {
          path: {
            business_id: businessId,
          },
        },
      })) as ToolResult,
    );

    row.list_pixels = parseText(
      (await client.callTool({
        name: "reddit_ads_list_pixels_by_business",
        arguments: {
          path: {
            business_id: businessId,
          },
        },
      })) as ToolResult,
    );

    row.list_product_catalogs = parseText(
      (await client.callTool({
        name: "reddit_ads_list_product_catalogs",
        arguments: {
          path: {
            business_id: businessId,
          },
        },
      })) as ToolResult,
    );

    row.query_funding_instruments = parseText(
      (await client.callTool({
        name: "reddit_ads_query_funding_instruments_by_business",
        arguments: {
          path: {
            business_id: businessId,
          },
          query: {
            "page.size": 25,
          },
          body: {
            data: {
              mode: "ALL",
            },
          },
        },
      })) as ToolResult,
    );

    const listAdAccountsPayload = row.list_ad_accounts as any;
    const adAccounts = Array.isArray(listAdAccountsPayload?.body?.data)
      ? listAdAccountsPayload.body.data
      : [];

    const adAccountDetails: Array<Record<string, unknown>> = [];
    for (const account of adAccounts) {
      const adAccountId = account?.id;
      if (typeof adAccountId !== "string") {
        continue;
      }

      const accountRow: Record<string, unknown> = {
        ad_account_id: adAccountId,
        ad_account_name: account?.name ?? null,
      };

      const accountReads: Array<[string, Record<string, unknown>]> = [
        [
          "reddit_ads_get_ad_account",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_campaigns",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_ad_groups",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_ads",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_saved_audiences",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_user_custom_audiences",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_lead_gen_forms",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_pixels_by_ad_account",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_profiles_by_ad_account",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_list_funding_instruments",
          { path: { ad_account_id: adAccountId } },
        ],
        [
          "reddit_ads_get_ad_account_history",
          {
            path: { ad_account_id: adAccountId },
            query: {
              "page.size": 10,
            },
            body: {
              data: {
                start_time: "2025-07-28T00:00:00Z",
                end_time: "2026-03-10T23:00:00Z",
              },
            },
          },
        ],
      ];

      for (const [toolName, argumentsObject] of accountReads) {
        accountRow[toolName] = parseText(
          (await client.callTool({
            name: toolName,
            arguments: argumentsObject,
          })) as ToolResult,
        );
      }

      const reportArgs = {
        path: { ad_account_id: adAccountId },
        query: {
          "page.size": 25,
        },
        body: {
          data: {
            starts_at: "2026-03-01T00:00:00Z",
            ends_at: "2026-03-10T23:59:59Z",
            breakdowns: ["DATE"],
            fields: ["IMPRESSIONS", "CLICKS", "SPEND"],
            time_zone_id: "America/New_York",
          },
        },
      };

      accountRow.reddit_ads_get_a_report = parseText(
        (await client.callTool({
          name: "reddit_ads_get_a_report",
          arguments: reportArgs,
        })) as ToolResult,
      );

      adAccountDetails.push(accountRow);
    }

    row.ad_accounts = adAccountDetails;
    businessDetails.push(row);
  }

  findings.discovery = businessDetails;

  console.log(JSON.stringify(findings, null, 2));
  await transport.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
