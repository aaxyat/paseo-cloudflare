import { settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { CloudflareSettingsScreen } from "./client/settings";
import {
  cloudflareSettings,
  cloudflareSettingsSchema,
  matchesTargetProvider,
} from "./shared/settings";

const CLOUDFLARE_METADATA_KEY = "cloudflare.enabled";
const cloudflareSettingsRpc = settingsRpc(cloudflareSettings.id);

export default function contribute(client: PluginClientContext) {
  const removeSettings = client.addSettingsScreen({
    id: "settings",
    title: "Cloudflare",
    icon: "Cloud",
    Component: CloudflareSettingsScreen,
  });

  const removeSlash = client.addSlashCommand({
    name: "cloudflare",
    description: "Run a Cloudflare task or configure Cloudflare MCP",
    argumentHint: "[prompt | on | off | settings]",
    context: "agent",
    async onSubmit({ args, agent, paseo, rpc, openSettings }) {
      const trimmed = args.trim();
      const lower = trimmed.toLowerCase();

      if (lower === "settings") {
        openSettings("settings");
        return;
      }

      const handle = paseo.agents.ref(agent.id);

      if (lower === "off") {
        await handle.setMetadata({ [CLOUDFLARE_METADATA_KEY]: false });
        await handle.reload();
        return;
      }

      const state = await rpc(cloudflareSettingsRpc.read, {});
      const settings =
        state.status === "ready"
          ? cloudflareSettingsSchema.parse(state.values)
          : cloudflareSettingsSchema.parse({});

      const autoAttached =
        settings.enabled &&
        matchesTargetProvider(agent.provider, settings.targetProviders);
      const currentOverride = agent.metadata[CLOUDFLARE_METADATA_KEY];
      const alreadyAttached =
        currentOverride === true || (currentOverride !== false && autoAttached);

      if (lower === "on" || !trimmed) {
        if (!alreadyAttached) {
          await handle.setMetadata({ [CLOUDFLARE_METADATA_KEY]: true });
          await handle.reload();
        }
        return;
      }

      if (!alreadyAttached) {
        await handle.setMetadata({ [CLOUDFLARE_METADATA_KEY]: true });
        await handle.reload();
      }

      await handle.send(trimmed);
    },
  });

  return () => {
    removeSettings();
    removeSlash();
  };
}
