# Cloudflare

Attaches Cloudflare's MCP server to Paseo agent sessions. Coding agents can search the Cloudflare API, read the documentation, and change account resources with the same tools Cloudflare ships to other MCP clients.

## How it works

When an interactive agent session opens for a configured target provider, the server hook adds a Cloudflare MCP entry to the session launch configuration and an optional workflow hint. The plugin writes nothing into the project directory.

The plugin owns sign-in. Pressing Sign in runs Cloudflare's OAuth flow from the Paseo host, catches the redirect on a loopback port, and writes the token to `~/.paseo/plugin-auth/cloudflare.json` with mode `0600`. The hook then injects the current access token as an `Authorization` header. Every provider you configure reuses that grant. That includes providers you add later. The token refreshes when it expires.

Setting `authMode` to `provider` restores the older behavior. The plugin injects only the server URL and each provider's own MCP client runs the OAuth flow. That mode still offers the `http` transport and the `mcp-remote` bridge (`npx -y mcp-remote https://mcp.cloudflare.com/mcp`).

## Setup

1. Open Settings -> Plugins -> Cloudflare, or run `/cloudflare settings` in an agent chat.
2. Under Authentication, press Sign in and approve the request in the tab that opens. Choose the account and scopes to grant.
3. List the Paseo provider IDs that should receive Cloudflare MCP automatically. The default is `antigravity,mistral-vibe`.
4. In an agent chat, run `/cloudflare <prompt>` to attach the server and send the request. `/cloudflare on`, `/cloudflare off`, and `/cloudflare settings` control a single agent.

By default the plugin targets `https://mcp.cloudflare.com/mcp`, the Cloudflare API MCP server. It exposes the Cloudflare API through `search` and `execute`, and the developer documentation through `docs`. Cloudflare also publishes narrower servers, listed in the repository README. Paste one into the MCP URL field to use it instead.

## Headless hosts

A daemon host without a browser completes sign-in the same way. Press Sign in and copy the link. Open it on any device, approve, then copy the address you land on and paste it into Paste redirect URL or code. The page will not load because nothing listens on that port. The plugin checks the state value, repeats the `redirect_uri` from the pending attempt, and exchanges the code for tokens on the host. You can paste the bare code instead of the whole URL.

## Capabilities and limits

- Adds no composer or sidebar UI. Configuration lives in Settings -> Plugins -> Cloudflare and you invoke it with `/cloudflare`.
- Reads the plugin settings on the Paseo host, the stored token file, and the `cloudflare.enabled` agent metadata or label that the slash command sets.
- Sign-in belongs to one Paseo host and does not transfer between machines. It is not an API token. For unattended runs, configure a scoped Cloudflare API token in the provider's own MCP client.
- The plugin skips background agents, history opens, and providers that already define a server under the configured key. When it skips an attach, it logs the reason.
- MCP tools run with the permissions the OAuth grant carries, so an agent can read or change only what the account and scopes you chose at sign-in allow.
