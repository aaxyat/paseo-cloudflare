import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { matchesTargetProvider, type CloudflareSettings } from "../shared/settings";

export const CLOUDFLARE_METADATA_KEY = "cloudflare.enabled";

export const CLOUDFLARE_PROMPT_HINT =
  "Cloudflare MCP is attached. When the user asks about Cloudflare products (Workers, Pages, KV, R2, D1, Hyperdrive, DNS, WAF, Zero Trust, Workers AI) or about their own Cloudflare account, use the Cloudflare MCP tools (search, execute, docs) instead of guessing API shapes or dashboard paths. Confirm with the user before destructive or billing-relevant changes, including deployments, DNS edits, deletions, and token creation.";

export function shouldAttachCloudflare(
  request: PluginSessionOpenRequest,
  settings: CloudflareSettings,
): boolean {
  if (request.background || request.purpose === "history") {
    return false;
  }

  const metaOverride = request.metadata[CLOUDFLARE_METADATA_KEY];
  const labelOverride = request.labels[CLOUDFLARE_METADATA_KEY];
  const override =
    typeof metaOverride === "boolean"
      ? metaOverride
      : labelOverride === "true"
        ? true
        : labelOverride === "false"
          ? false
          : undefined;

  if (override === false) return false;
  if (override === true) return true;

  if (!settings.enabled) return false;
  return matchesTargetProvider(request.provider, settings.targetProviders);
}

export function buildCloudflareMcpServer(
  settings: CloudflareSettings,
  accessToken?: string,
): PluginSessionOpenRequest["mcpServers"][string] {
  if (accessToken) {
    return {
      type: "http",
      url: settings.serverUrl,
      headers: { Authorization: `Bearer ${accessToken}` },
    };
  }
  if (settings.transport === "mcp-remote") {
    return {
      type: "stdio",
      command: "npx",
      args: ["-y", "mcp-remote", settings.serverUrl],
    };
  }
  return {
    type: "http",
    url: settings.serverUrl,
  };
}
