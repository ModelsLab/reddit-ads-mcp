import fs from "node:fs/promises";
import path from "node:path";

const specUrl = "https://ads-api.reddit.com/api/v3/openapi.json";
const destination = path.resolve(
  process.cwd(),
  "specs",
  "reddit-ads-openapi.v3.json",
);

const response = await fetch(specUrl);
if (!response.ok) {
  throw new Error(`Failed to fetch ${specUrl}: HTTP ${response.status}`);
}

const body = await response.text();
JSON.parse(body);
await fs.writeFile(destination, body, "utf8");
console.log(`Saved Reddit Ads OpenAPI spec to ${destination}`);
