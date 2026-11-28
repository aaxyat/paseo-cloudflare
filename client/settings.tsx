import { type PluginSurfaceProps, useRpc, useSettings } from "@getpaseo/plugin/client";
import {
  copyText,
  Loading,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";
import {
  authCompleteRpc,
  authSignInRpc,
  authSignOutRpc,
  authStatusRpc,
} from "../shared/contracts";
import {
  cloudflareSettings,
  cloudflareSettingsSchema,
  type CloudflareSettings,
} from "../shared/settings";

const TRANSPORT_OPTIONS = [
  { label: "HTTP (direct MCP URL)", value: "http" },
  { label: "mcp-remote (via npx stdio bridge)", value: "mcp-remote" },
] as const;

const AUTH_MODE_OPTIONS = [
  { label: "Sign in here (shared by every provider)", value: "plugin" },
  { label: "Each provider signs in itself", value: "provider" },
] as const;

export function CloudflareSettingsScreen({ theme, layout }: PluginSurfaceProps) {
  const settings = useSettings(cloudflareSettings);
  const toast = useToast();
  const queryClient = useQueryClient();

  const statusRpc = useRpc(authStatusRpc);
  const signInRpc = useRpc(authSignInRpc);
  const signOutRpc = useRpc(authSignOutRpc);
  const completeRpc = useRpc(authCompleteRpc);

  const [authorizationUrl, setAuthorizationUrl] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");

  const status = useQuery({
    queryKey: ["cloudflare-auth-status"],
    queryFn: () => statusRpc({}),
    refetchInterval: 4000,
  });

  const signIn = useMutation({
    mutationFn: () => signInRpc({}),
    onSuccess: async (result) => {
      if (result.status === "error") {
        toast.error(result.message ?? "Could not start the sign-in flow");
      } else if (result.status === "redirected") {
        setAuthorizationUrl(result.authorizationUrl);
        toast.show("Browser opened. If it could not open, copy the link below.");
      } else {
        toast.show("Already signed in");
      }
      await queryClient.invalidateQueries({ queryKey: ["cloudflare-auth-status"] });
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const signOut = useMutation({
    mutationFn: () => signOutRpc({}),
    onSuccess: async () => {
      toast.show("Signed out");
      setAuthorizationUrl(null);
      await queryClient.invalidateQueries({ queryKey: ["cloudflare-auth-status"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const complete = useMutation({
    mutationFn: () => completeRpc({ redirect: pasted.trim() }),
    onSuccess: async (result) => {
      if (result.status === "error") {
        toast.error(result.message ?? "Could not finish the sign-in");
      } else {
        toast.show("Signed in");
        setPasted("");
        setAuthorizationUrl(null);
      }
      await queryClient.invalidateQueries({ queryKey: ["cloudflare-auth-status"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (settings.status === "loading") {
    return <Loading />;
  }

  if (settings.status !== "ready") {
    return (
      <View style={{ padding: layout.compact ? 16 : 24 }}>
        <Text style={{ color: theme.colors.foreground }}>
          Unable to load Cloudflare settings: {settings.error}
        </Text>
      </View>
    );
  }

  const values = settings.values;
  const revision = settings.revision;
  const signedIn = status.data?.signedIn === true;

  async function savePatch(patch: Partial<CloudflareSettings>) {
    const parsed = cloudflareSettingsSchema.safeParse({ ...values, ...patch });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Invalid Cloudflare setting");
      return;
    }
    const ok = await settings.save(parsed.data, revision);
    if (!ok && settings.saveError) {
      toast.error(settings.saveError);
    }
  }

  return (
    <View style={{ gap: 16 }}>
      <SettingsSection title="Authentication">
        <SettingsCard>
          <SettingsSelect
            label="Who signs in"
            hint="Signing in here stores the token on the Paseo host, so every provider and every new provider reuses it. Provider mode leaves OAuth to each provider's own MCP client."
            value={values.authMode}
            options={AUTH_MODE_OPTIONS}
            disabled={settings.saving}
            onValueChange={(authMode) => void savePatch({ authMode })}
          />
          <SettingsRow
            label={signedIn ? "Signed in" : "Not signed in"}
            hint={
              signedIn
                ? `Token stored on this host${status.data?.expiresAt ? `, access token expires ${new Date(status.data.expiresAt).toLocaleString()}` : ""}. It refreshes automatically.`
                : "Press Sign in, then finish the Cloudflare authorization in the browser tab that opens."
            }
          />
          {values.authMode === "plugin" ? (
            <>
              <SettingsAction
                label="Sign in with Cloudflare"
                actionLabel={signIn.isPending ? "Starting..." : "Sign in"}
                disabled={signIn.isPending}
                onPress={() => signIn.mutate()}
              />
              {authorizationUrl ? (
                <>
                  <SettingsRow
                    label="Sign-in link"
                    hint="Open this on any device, then paste the redirect you land on below. Use this when the host has no browser."
                  />
                  <SettingsAction
                    label="Copy the sign-in link"
                    actionLabel="Copy link"
                    onPress={() => {
                      void copyText(authorizationUrl);
                      toast.show("Sign-in link copied");
                    }}
                  />
                  <SettingsInput
                    label="Paste redirect URL or code"
                    hint="The address you land on after approving, or just its code value."
                    placeholder="http://127.0.0.1:PORT/callback?code=...&state=..."
                    initialValue=""
                    disabled={complete.isPending}
                    onChangeText={setPasted}
                  />
                  <SettingsAction
                    label="Finish the sign-in"
                    actionLabel={complete.isPending ? "Finishing..." : "Finish sign-in"}
                    disabled={!pasted.trim() || complete.isPending}
                    onPress={() => complete.mutate()}
                  />
                </>
              ) : null}
              <SettingsAction
                label="Remove the stored token"
                actionLabel={signOut.isPending ? "Signing out..." : "Sign out"}
                disabled={!signedIn || signOut.isPending}
                onPress={() => signOut.mutate()}
              />
            </>
          ) : null}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Cloudflare MCP">
        <SettingsCard>
          <SettingsSwitch
            label="Enable automatic injection"
            hint="Attach Cloudflare MCP when opening agents for target providers."
            value={values.enabled}
            disabled={settings.saving}
            onValueChange={(enabled) => void savePatch({ enabled })}
          />
          <SettingsSelect
            label="Transport"
            hint="Only used in provider mode. In plugin mode the server is always injected over HTTP with the stored token."
            value={values.transport}
            options={TRANSPORT_OPTIONS}
            disabled={settings.saving || values.authMode === "plugin"}
            onValueChange={(transport) => void savePatch({ transport })}
          />
          <SettingsInput
            label="MCP URL"
            hint="Cloudflare API MCP by default. The product servers (docs, browser, containers, dex, casb, agents) each have their own /mcp URL."
            initialValue={values.serverUrl}
            placeholder="https://mcp.cloudflare.com/mcp"
            disabled={settings.saving}
            onChangeText={(text) => {
              const trimmed = text.trim();
              if (
                trimmed !== values.serverUrl &&
                cloudflareSettingsSchema.shape.serverUrl.safeParse(trimmed).success
              ) {
                void savePatch({ serverUrl: trimmed });
              }
            }}
          />
          <SettingsInput
            label="Server key"
            hint="Name under mcpServers (must not collide with saved servers)."
            initialValue={values.serverName}
            placeholder="cloudflare"
            disabled={settings.saving}
            onChangeText={(text) => {
              const trimmed = text.trim();
              if (trimmed && trimmed !== values.serverName) {
                void savePatch({ serverName: trimmed });
              }
            }}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Providers & Guidance">
        <SettingsCard>
          <SettingsInput
            label="Target providers"
            hint="Comma-separated provider IDs (e.g. antigravity,mistral-vibe). Leave out providers that already configure Cloudflare MCP natively."
            initialValue={values.targetProviders}
            placeholder="antigravity,mistral-vibe"
            disabled={settings.saving}
            onChangeText={(text) => {
              if (text !== values.targetProviders) {
                void savePatch({ targetProviders: text });
              }
            }}
          />
          <SettingsSwitch
            label="Append Cloudflare prompt guidance"
            hint="Instruct target agents to use Cloudflare MCP tools for /cloudflare or Cloudflare requests."
            value={values.includePromptHint}
            disabled={settings.saving}
            onValueChange={(includePromptHint) => void savePatch({ includePromptHint })}
          />
          <SettingsRow
            label="Calling Cloudflare"
            hint="Use /cloudflare [prompt], /cloudflare on, /cloudflare off, or /cloudflare settings in any agent chat."
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
