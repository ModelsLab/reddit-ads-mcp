import fs from "node:fs";
import path from "node:path";

export type RedditAdsConfig = {
  appId: string;
  appSecret: string;
  redirectUri?: string;
  refreshToken?: string;
  accessToken?: string;
  scopes: string[];
  userAgent: string;
  apiBaseUrl: string;
  oauthBaseUrl: string;
  allowClientCredentialsFallback: boolean;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): RedditAdsConfig {
  const mergedEnv = loadDotEnv(env);
  const appId = mergedEnv.REDDIT_APP_ID ?? mergedEnv.REDDIT_CLIENT_ID ?? "";
  const appSecret =
    mergedEnv.REDDIT_APP_SECRET ?? mergedEnv.REDDIT_CLIENT_SECRET ?? "";

  if (!appId || !appSecret) {
    throw new Error(
      "Missing Reddit app credentials. Set REDDIT_APP_ID and REDDIT_APP_SECRET.",
    );
  }

  return {
    appId,
    appSecret,
    redirectUri: mergedEnv.REDDIT_REDIRECT_URI,
    refreshToken: mergedEnv.REDDIT_REFRESH_TOKEN,
    accessToken: mergedEnv.REDDIT_ACCESS_TOKEN,
    scopes: parseScopes(
      mergedEnv.REDDIT_SCOPES ?? "adsread,adsedit,adsconversions,history,read",
    ),
    userAgent:
      mergedEnv.REDDIT_USER_AGENT ??
      `mcp:reddit-ads-mcp:v0.1.0 (by /u/${mergedEnv.REDDIT_USERNAME ?? "unknown"})`,
    apiBaseUrl:
      mergedEnv.REDDIT_ADS_API_BASE_URL ?? "https://ads-api.reddit.com/api/v3",
    oauthBaseUrl:
      mergedEnv.REDDIT_OAUTH_BASE_URL ?? "https://www.reddit.com/api/v1",
    allowClientCredentialsFallback:
      mergedEnv.REDDIT_ALLOW_CLIENT_CREDENTIALS_FALLBACK === "true",
  };
}

function loadDotEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const mergedEnv = { ...env };
  const envPath = path.resolve(process.cwd(), ".env");

  if (!fs.existsSync(envPath)) {
    return mergedEnv;
  }

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) {
      continue;
    }
    const index = line.indexOf("=");
    if (index === -1) {
      continue;
    }

    const key = line.slice(0, index).trim();
    if (!key || key in mergedEnv) {
      continue;
    }

    mergedEnv[key] = line.slice(index + 1).trim();
  }

  return mergedEnv;
}

function parseScopes(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}
