#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { getOperations } from "./openapi.js";
import { RedditAdsApiError, RedditAdsClient } from "./reddit-api.js";

type ToolHandler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}>;

const server = new Server(
  {
    name: "reddit-ads-mcp",
    version: "0.1.0",
  },
  {
    capabilities: {
      tools: {
        listChanged: true,
      },
    },
  },
);

const redditAds = new RedditAdsClient();
const tools = createTools(redditAds);
const toolMap = new Map(tools.map((tool) => [tool.name, tool]));

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: tools.map(({ name, title, description, inputSchema }) => ({
    name,
    title,
    description,
    inputSchema,
  })),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const tool = toolMap.get(request.params.name);
  if (!tool) {
    return errorResult(`Unknown tool: ${request.params.name}`);
  }

  try {
    return await tool.handler((request.params.arguments ?? {}) as Record<string, unknown>);
  } catch (error) {
    return errorResult(formatErrorMessage(error));
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);

function createTools(client: RedditAdsClient): Array<
  Tool & {
    handler: ToolHandler;
  }
> {
  const staticTools: Array<
    Tool & {
      handler: ToolHandler;
    }
  > = [
    {
      name: "reddit_ads_auth_status",
      title: "Reddit Ads Auth Status",
      description:
        "Inspect configured Reddit Ads authentication state and probe whether the current auth can access the live API.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      } as any,
      handler: async () => successResult(await client.authStatus()),
    },
    {
      name: "reddit_ads_auth_get_authorization_url",
      title: "Reddit Ads Auth Get Authorization URL",
      description:
        "Generate the Reddit OAuth authorization URL needed to grant user-level Ads API access. Requires REDDIT_REDIRECT_URI.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          state: {
            type: "string",
            description: "Opaque CSRF state value.",
          },
          duration: {
            type: "string",
            enum: ["temporary", "permanent"],
            description: "OAuth token duration.",
          },
          scopes: {
            type: "array",
            items: { type: "string" },
            description:
              "Optional scope override. Defaults to REDDIT_SCOPES or adsread,adsedit,adsconversions,history,read.",
          },
        },
      } as any,
      handler: async (args) =>
        successResult({
          authorization_url: await client.getAuthorizationUrl({
            state: asOptionalString(args.state),
            duration: asOptionalString(args.duration) as
              | "temporary"
              | "permanent"
              | undefined,
            scopes: asOptionalStringArray(args.scopes),
          }),
        }),
    },
    {
      name: "reddit_ads_auth_exchange_code",
      title: "Reddit Ads Auth Exchange Code",
      description:
        "Exchange a Reddit OAuth authorization code for access and refresh tokens.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          code: {
            type: "string",
            description: "Authorization code returned by Reddit OAuth.",
          },
        },
        required: ["code"],
      } as any,
      handler: async (args) =>
        successResult(
          await client.exchangeAuthorizationCode(asRequiredString(args.code, "code")),
        ),
    },
    {
      name: "reddit_ads_auth_refresh_access_token",
      title: "Reddit Ads Auth Refresh Access Token",
      description:
        "Refresh a Reddit OAuth access token using REDDIT_REFRESH_TOKEN or an explicit refresh_token argument.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          refresh_token: {
            type: "string",
            description:
              "Optional explicit refresh token. If omitted, REDDIT_REFRESH_TOKEN is used.",
          },
        },
      } as any,
      handler: async (args) =>
        successResult(
          await client.refreshAccessToken(asOptionalString(args.refresh_token)),
        ),
    },
  ];

  const operationTools = getOperations().map((operation) => ({
    name: operation.toolName,
    title: operation.title,
    description: `${operation.description}\n\nDocs: ${operation.docsUrl}`,
    inputSchema: operation.inputSchema as any,
    handler: async (args: Record<string, unknown>) => {
      const response = await client.callOperation(operation, {
        path: asRecord(args.path),
        query: asRecord(args.query),
        body: args.body,
        pagination: asPagination(args.pagination),
      });

      return successResult({
        operation_id: operation.operationId,
        method: operation.method,
        path: operation.path,
        docs_url: operation.docsUrl,
        scopes: operation.securityScopes,
        status: response.status,
        headers: response.headers,
        pages_fetched: response.pagesFetched,
        body: response.body,
      });
    },
  }));

  return [...staticTools, ...operationTools] as Array<
    Tool & {
      handler: ToolHandler;
    }
  >;
}

function successResult(payload: Record<string, unknown>) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
  };
}

function errorResult(message: string) {
  return {
    content: [
      {
        type: "text" as const,
        text: message,
      },
    ],
    isError: true,
  };
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof RedditAdsApiError) {
    return JSON.stringify(
      {
        message: error.message,
        status: error.status,
        details: error.details,
        headers: error.headers,
      },
      null,
      2,
    );
  }

  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function asPagination(
  value: unknown,
): { auto_follow?: boolean; max_pages?: number } | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  return {
    auto_follow:
      typeof record.auto_follow === "boolean" ? record.auto_follow : undefined,
    max_pages:
      typeof record.max_pages === "number" ? record.max_pages : undefined,
  };
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asOptionalStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  return value.filter((entry): entry is string => typeof entry === "string");
}

function asRequiredString(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required string field: ${fieldName}`);
  }
  return value;
}
