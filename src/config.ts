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
  const appId = env.REDDIT_APP_ID ?? env.REDDIT_CLIENT_ID ?? "";
  const appSecret = env.REDDIT_APP_SECRET ?? env.REDDIT_CLIENT_SECRET ?? "";

  if (!appId || !appSecret) {
    throw new Error(
      "Missing Reddit app credentials. Set REDDIT_APP_ID and REDDIT_APP_SECRET.",
    );
  }

  return {
    appId,
    appSecret,
    redirectUri: env.REDDIT_REDIRECT_URI,
    refreshToken: env.REDDIT_REFRESH_TOKEN,
    accessToken: env.REDDIT_ACCESS_TOKEN,
    scopes: parseScopes(
      env.REDDIT_SCOPES ?? "adsread,adsedit,adsconversions,history,read",
    ),
    userAgent:
      env.REDDIT_USER_AGENT ??
      `mcp:reddit-ads-mcp:v0.1.0 (by /u/${env.REDDIT_USERNAME ?? "unknown"})`,
    apiBaseUrl: env.REDDIT_ADS_API_BASE_URL ?? "https://ads-api.reddit.com/api/v3",
    oauthBaseUrl: env.REDDIT_OAUTH_BASE_URL ?? "https://www.reddit.com/api/v1",
    allowClientCredentialsFallback:
      env.REDDIT_ALLOW_CLIENT_CREDENTIALS_FALLBACK === "true",
  };
}

function parseScopes(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}
