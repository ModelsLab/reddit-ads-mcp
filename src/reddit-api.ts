import { loadConfig, type RedditAdsConfig } from "./config.js";
import type { OperationDescriptor } from "./openapi.js";

type AuthMode = "access_token" | "refresh_token" | "client_credentials";

type TokenState = {
  accessToken: string;
  expiresAt?: number;
  mode: AuthMode;
  scope?: string;
};

export type ApiResult = {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  pagesFetched: number;
};

export class RedditAdsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: unknown,
    readonly headers: Record<string, string>,
  ) {
    super(message);
  }
}

export class RedditAdsClient {
  private readonly config: RedditAdsConfig;
  private tokenState?: TokenState;

  constructor(config = loadConfig()) {
    this.config = config;
  }

  getConfig(): RedditAdsConfig {
    return this.config;
  }

  async getAuthorizationUrl(params?: {
    state?: string;
    duration?: "temporary" | "permanent";
    scopes?: string[];
  }): Promise<string> {
    const redirectUri = this.config.redirectUri;
    if (!redirectUri) {
      throw new Error("Missing REDDIT_REDIRECT_URI for OAuth authorization URL generation.");
    }

    const url = new URL(`${this.config.oauthBaseUrl}/authorize`);
    url.searchParams.set("client_id", this.config.appId);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", params?.state ?? "reddit-ads-mcp");
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("duration", params?.duration ?? "permanent");
    url.searchParams.set(
      "scope",
      (params?.scopes ?? this.config.scopes).join(","),
    );
    return url.toString();
  }

  async exchangeAuthorizationCode(code: string): Promise<{
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope: string;
    token_type: string;
  }> {
    const redirectUri = this.config.redirectUri;
    if (!redirectUri) {
      throw new Error("Missing REDDIT_REDIRECT_URI for authorization code exchange.");
    }

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    });

    return this.fetchOAuthToken(body);
  }

  async refreshAccessToken(refreshToken = this.config.refreshToken): Promise<{
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope: string;
    token_type: string;
  }> {
    if (!refreshToken) {
      throw new Error("Missing REDDIT_REFRESH_TOKEN for token refresh.");
    }

    const token = await this.fetchOAuthToken(
      new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    );

    this.tokenState = {
      accessToken: token.access_token,
      expiresAt: Date.now() + token.expires_in * 1000 - 60_000,
      mode: "refresh_token",
      scope: token.scope,
    };

    return token;
  }

  async authStatus(): Promise<Record<string, unknown>> {
    const status: Record<string, unknown> = {
      auth_mode_precedence: [
        "REDDIT_ACCESS_TOKEN",
        "REDDIT_REFRESH_TOKEN",
        "client_credentials fallback",
      ],
      configured: {
        app_id: maskValue(this.config.appId),
        app_secret_present: Boolean(this.config.appSecret),
        redirect_uri_present: Boolean(this.config.redirectUri),
        refresh_token_present: Boolean(this.config.refreshToken),
        access_token_present: Boolean(this.config.accessToken),
        scopes: this.config.scopes,
        allow_client_credentials_fallback:
          this.config.allowClientCredentialsFallback,
      },
    };

    try {
      const token = await this.getAccessToken();
      status.active_token = {
        mode: token.mode,
        scope: token.scope ?? null,
        expires_at: token.expiresAt ? new Date(token.expiresAt).toISOString() : null,
      };
    } catch (error) {
      status.token_error = toErrorPayload(error);
      return status;
    }

    try {
      const response = await this.rawRequest("GET", "/time_zones");
      status.probe_list_time_zones = {
        ok: true,
        status: response.status,
      };
    } catch (error) {
      status.probe_list_time_zones = {
        ok: false,
        error: toErrorPayload(error),
      };
    }

    try {
      const response = await this.rawRequest("GET", "/me/businesses");
      status.probe_list_my_businesses = {
        ok: true,
        status: response.status,
      };
    } catch (error) {
      status.probe_list_my_businesses = {
        ok: false,
        error: toErrorPayload(error),
      };
    }

    return status;
  }

  async callOperation(
    operation: OperationDescriptor,
    args: {
      path?: Record<string, unknown>;
      query?: Record<string, unknown>;
      body?: unknown;
      pagination?: {
        auto_follow?: boolean;
        max_pages?: number;
      };
    },
  ): Promise<ApiResult> {
    const initialPath = interpolatePath(operation.path, args.path ?? {});
    const pagination = args.pagination ?? {};

    const firstResponse = await this.rawRequest(
      operation.method,
      initialPath,
      args.query,
      args.body,
    );

    const bodies: unknown[] = [firstResponse.body];
    let pagesFetched = 1;
    let current = firstResponse.body as { pagination?: { next_url?: string | null } };
    let latestHeaders = firstResponse.headers;
    let latestStatus = firstResponse.status;

    if (pagination.auto_follow) {
      const maxPages = Math.max(1, Math.min(25, pagination.max_pages ?? 5));
      while (
        pagesFetched < maxPages &&
        current?.pagination?.next_url &&
        typeof current.pagination.next_url === "string"
      ) {
        const nextResponse = await this.rawRequestFromUrl(current.pagination.next_url);
        bodies.push(nextResponse.body);
        current = nextResponse.body as { pagination?: { next_url?: string | null } };
        latestHeaders = nextResponse.headers;
        latestStatus = nextResponse.status;
        pagesFetched += 1;
      }
    }

    return {
      status: latestStatus,
      headers: latestHeaders,
      body: pagesFetched === 1 ? firstResponse.body : { pages: bodies },
      pagesFetched,
    };
  }

  private async getAccessToken(): Promise<TokenState> {
    if (this.tokenState?.accessToken) {
      if (!this.tokenState.expiresAt || this.tokenState.expiresAt > Date.now()) {
        return this.tokenState;
      }
    }

    if (this.config.accessToken) {
      this.tokenState = {
        accessToken: this.config.accessToken,
        mode: "access_token",
      };
      return this.tokenState;
    }

    if (this.config.refreshToken) {
      await this.refreshAccessToken(this.config.refreshToken);
      if (this.tokenState) {
        return this.tokenState;
      }
    }

    if (this.config.allowClientCredentialsFallback) {
      const token = await this.fetchOAuthToken(
        new URLSearchParams({
          grant_type: "client_credentials",
          scope: this.config.scopes.join(" "),
        }),
      );

      this.tokenState = {
        accessToken: token.access_token,
        expiresAt: Date.now() + token.expires_in * 1000 - 60_000,
        mode: "client_credentials",
        scope: token.scope,
      };
      return this.tokenState;
    }

    throw new Error(
      "No usable Reddit Ads auth flow configured. Provide REDDIT_REFRESH_TOKEN or REDDIT_ACCESS_TOKEN. Client credentials fallback is disabled by default because it does not grant normal Ads account access.",
    );
  }

  private async fetchOAuthToken(body: URLSearchParams): Promise<{
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope: string;
    token_type: string;
  }> {
    const response = await fetch(`${this.config.oauthBaseUrl}/access_token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(
          `${this.config.appId}:${this.config.appSecret}`,
        ).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": this.config.userAgent,
      },
      body,
    });

    const payload = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      throw new RedditAdsApiError(
        `OAuth token request failed with HTTP ${response.status}.`,
        response.status,
        payload,
        collectHeaders(response.headers),
      );
    }

    return payload as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
      scope: string;
      token_type: string;
    };
  }

  private async rawRequest(
    method: string,
    apiPath: string,
    query?: Record<string, unknown>,
    body?: unknown,
  ): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
    const url = new URL(`${this.config.apiBaseUrl}${apiPath}`);
    appendQuery(url, query ?? {});
    return this.fetchJson(url, method, body);
  }

  private async rawRequestFromUrl(url: string): Promise<{
    status: number;
    headers: Record<string, string>;
    body: unknown;
  }> {
    return this.fetchJson(new URL(url), "GET");
  }

  private async fetchJson(
    url: URL,
    method: string,
    body?: unknown,
  ): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
    const token = await this.getAccessToken();
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token.accessToken}`,
        Accept: "application/json",
        "Content-Type": body === undefined ? "application/json" : "application/json",
        "User-Agent": this.config.userAgent,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const headers = collectHeaders(response.headers);
    const responseBody = await parseResponseBody(response);

    if (!response.ok) {
      throw new RedditAdsApiError(
        `Reddit Ads API request failed with HTTP ${response.status}.`,
        response.status,
        responseBody,
        headers,
      );
    }

    return {
      status: response.status,
      headers,
      body: responseBody,
    };
  }
}

function interpolatePath(
  apiPath: string,
  pathParams: Record<string, unknown>,
): string {
  return apiPath.replaceAll(/\{([^}]+)\}/g, (_match, key: string) => {
    const value = pathParams[key];
    if (value === undefined || value === null) {
      throw new Error(`Missing required path parameter: ${key}`);
    }
    return encodeURIComponent(String(value));
  });
}

function appendQuery(url: URL, query: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") {
      continue;
    }

    if (Array.isArray(value)) {
      url.searchParams.set(
        key,
        value.map((entry) => String(entry)).join(","),
      );
      continue;
    }

    if (typeof value === "object") {
      url.searchParams.set(key, JSON.stringify(value));
      continue;
    }

    url.searchParams.set(key, String(value));
  }
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return response.json();
  }

  return response.text();
}

function collectHeaders(headers: Headers): Record<string, string> {
  const collected: Record<string, string> = {};
  for (const [key, value] of headers.entries()) {
    if (
      key.startsWith("ratelimit") ||
      key === "x-request-id" ||
      key === "content-type"
    ) {
      collected[key] = value;
    }
  }
  return collected;
}

function maskValue(value: string): string {
  if (value.length <= 6) {
    return "*".repeat(value.length);
  }
  return `${value.slice(0, 3)}...${value.slice(-3)}`;
}

function toErrorPayload(error: unknown): Record<string, unknown> {
  if (error instanceof RedditAdsApiError) {
    return {
      name: error.name,
      message: error.message,
      status: error.status,
      details: error.details,
      headers: error.headers,
    };
  }

  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
    };
  }

  return {
    message: String(error),
  };
}
