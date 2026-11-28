# Cloudflare

Attaches Cloudflare's MCP servers to Paseo agent sessions so coding agents can search the Cloudflare API, read documentation, and make account changes through the same tools Cloudflare ships to other MCP clients.

## How it works

When an interactive agent session opens for a configured target provider, the server hook adds a Cloudflare MCP entry to the session launch configuration and, optionally, a short workflow hint. Nothing is written into the project directory.

Sign-in is owned by the plugin rather than by each provider. Pressing Sign in runs Cloudflare's OAuth flow from the Paseo host, catches the redirect on a loopback port, and stores the resulting token at `~/.paseo/plugin-auth/cloudflare.json` with mode `0600`. The hook then injects the current access token as an `Authorization` header, so every configured provider — including providers added later — reuses the same grant without signing in again. Tokens refresh on their own when they expire.

Setting `authMode` to `provider` restores the older behavior: the plugin injects only the server URL, and each provider's own MCP client performs the OAuth flow. That mode still offers the `http` and `mcp-remote` (`npx -y mcp-remote https://mcp.cloudflare.com/mcp`) transports.

## Setup

1. Open Settings -> Plugins -> Cloudflare, or run `/cloudflare settings` in an agent chat.
2. Under Authentication, press Sign in and finish the Cloudflare authorization in the browser tab that opens, choosing the account and scopes to grant.
3. List the Paseo provider IDs that should receive Cloudflare MCP automatically. The default is `antigravity,mistral-vibe`, which matches the providers installed on this host.
4. In an agent chat, use `/cloudflare <prompt>` to attach the server if it is not attached yet and send the request. `/cloudflare on`, `/cloudflare off`, and `/cloudflare settings` control a single agent.

By default the plugin targets `https://mcp.cloudflare.com/mcp`, the Cloudflare API MCP server. It exposes the whole Cloudflare API through `search` and `execute`, plus a `docs` tool for the developer documentation. Cloudflare also publishes narrower servers, including `https://docs.mcp.cloudflare.com/mcp`, `https://browser.mcp.cloudflare.com/mcp`, `https://containers.mcp.cloudflare.com/mcp`, `https://dex.mcp.cloudflare.com/mcp`, `https://casb.mcp.cloudflare.com/mcp`, and `https://agents.cloudflare.com/mcp`. Paste any of them into the MCP URL field to use one instead.

## Headless hosts

A daemon host with no browser still completes sign-in. Press Sign in, copy the link it shows, open that link on any device, approve, then copy the address you land on (it will fail to load, which is expected) and paste it into Paste redirect URL or code. The plugin verifies the state value, repeats the redirect_uri from the pending attempt, and exchanges the code for tokens on the host. Only the code value is needed if you paste that instead of the whole URL.

## Capabilities and limits

- Adds no composer or sidebar UI. Configuration lives in Settings -> Plugins -> Cloudflare and invocation uses `/cloudflare`.
- Reads the plugin settings stored on the Paseo host, the stored token file, and the `cloudflare.enabled` agent metadata or label used by the slash command.
- Sign-in is per Paseo host, not shared between machines. It is not an API token; for unattended use, configure the provider's own MCP client with a scoped Cloudflare API token instead.
- Skips background agents, history opens, and providers that already define a server under the configured key. A missed attach is logged with the reason.
- MCP tools run with whatever permissions the OAuth grant carries, so the account and scopes chosen at sign-in bound what an agent can read or change.
