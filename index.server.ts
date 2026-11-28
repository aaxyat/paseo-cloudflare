import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  buildCloudflareMcpServer,
  CLOUDFLARE_PROMPT_HINT,
  shouldAttachCloudflare,
} from "./server/cloudflare";
import { accessToken, completeSignIn, readStatus, signIn, signOut } from "./server/oauth";
import {
  authCompleteRpc,
  authSignInRpc,
  authSignOutRpc,
  authStatusRpc,
} from "./shared/contracts";
import { cloudflareSettings, cloudflareSettingsSchema } from "./shared/settings";

const STORAGE_ID = "cloudflare";

export default function contribute(server: PluginServerContext) {
  const settingsStore = server.registerSettings(cloudflareSettings);

  async function loadSettings() {
    const state = await settingsStore.read();
    return state.status === "ready"
      ? state.values
      : cloudflareSettingsSchema.parse({});
  }

  server.handle(authStatusRpc, async () => readStatus(STORAGE_ID));
  server.handle(authSignOutRpc, async () => signOut(STORAGE_ID));
  server.handle(authCompleteRpc, async ({ redirect }) =>
    completeSignIn(STORAGE_ID, (await loadSettings()).serverUrl, redirect),
  );
  server.handle(authSignInRpc, async () => {
    const settings = await loadSettings();
    return signIn(STORAGE_ID, settings.serverUrl);
  });

  const removeHook = server.addHook("agent.open.before", async ({ request }) => {
    const settings = await loadSettings();

    if (!shouldAttachCloudflare(request, settings)) {
      return undefined;
    }

    if (request.mcpServers[settings.serverName]) {
      return undefined;
    }

    const token =
      settings.authMode === "plugin"
        ? await accessToken(STORAGE_ID, settings.serverUrl)
        : undefined;

    if (settings.authMode === "plugin" && !token) {
      console.log(
        `[cloudflare] Not attaching ${settings.serverUrl}: run Sign in under Settings -> Plugins -> Cloudflare`,
      );
      return undefined;
    }

    const nextMcpServers = {
      ...request.mcpServers,
      [settings.serverName]: buildCloudflareMcpServer(settings, token),
    };

    const nextPrompt = settings.includePromptHint
      ? [...(request.appendSystemPrompt ?? []), CLOUDFLARE_PROMPT_HINT]
      : request.appendSystemPrompt;

    console.log(
      `[cloudflare] Attached ${token ? "plugin-authed" : settings.transport} MCP (${settings.serverName}) to ${request.provider} agent ${request.agentId}`,
    );

    return {
      ...request,
      mcpServers: nextMcpServers,
      appendSystemPrompt: nextPrompt,
    };
  });

  return () => {
    removeHook();
  };
}
