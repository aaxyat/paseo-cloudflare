# paseo-cloudflare

A [Paseo](https://paseo.sh/) plugin that attaches Cloudflare's MCP server (`https://mcp.cloudflare.com/mcp`) to agent sessions and adds a `/cloudflare` slash command.

## Features

- Settings at `Settings > Plugins > Cloudflare`. No composer buttons or sidebar items.
- Sign-in is handled by the plugin. One Cloudflare OAuth grant is stored on the Paseo host and reused by every configured provider, including providers added later.
- Tokens refresh automatically, and the settings screen shows when the current access token expires.
- Headless hosts finish the same sign-in by pasting the redirect back, so no port forwarding is needed.
- `/cloudflare` slash command:
  - `/cloudflare <prompt>` — attaches Cloudflare MCP for the active agent session (reloading if needed) and sends the prompt.
  - `/cloudflare` or `/cloudflare on` — enables Cloudflare MCP for the current agent.
  - `/cloudflare off` — detaches Cloudflare MCP from the current agent.
  - `/cloudflare settings` — opens the Cloudflare plugin settings screen.
- Provider targeting: configure which Paseo providers receive Cloudflare MCP automatically (default: `antigravity,mistral-vibe`).

## Install

Turn on `Enable plugins` in `Settings > Plugins`, then install from GitHub:

```bash
paseo plugin add git:aaxyat/paseo-cloudflare

# or pin to a release
paseo plugin add git:aaxyat/paseo-cloudflare --ref v0.1.0
```

## Authentication

The default endpoint is the Cloudflare API MCP server, which speaks the whole Cloudflare API through its `search`, `execute`, and `docs` tools.

1. Open `Settings > Plugins > Cloudflare` and press Sign in.
2. Approve the request in the browser tab that opens, choosing the account and scopes to grant.
3. The plugin stores the result at `~/.paseo/plugin-auth/cloudflare.json` with mode `0600` and injects the access token as an `Authorization` header for every target provider.

On a host without a browser, press Sign in, copy the sign-in link, open it on another device, then paste the address you land on into `Paste redirect URL or code` and press Finish sign-in. The redirect fails to load, which is expected; the code is what matters.

To leave OAuth to each provider instead, set `authMode` to `provider`. In that mode each provider's MCP client signs in on its own, and the `mcp-remote` transport (`npx -y mcp-remote https://mcp.cloudflare.com/mcp`) is available for clients that only speak stdio.

For unattended use, a scoped Cloudflare API token passed by the provider's own MCP configuration avoids the browser entirely; this plugin's sign-in is interactive by design.

### Other Cloudflare MCP servers

Cloudflare also publishes narrower servers. Paste one of these into the MCP URL field to use it instead of the API server:

- `https://docs.mcp.cloudflare.com/mcp`
- `https://browser.mcp.cloudflare.com/mcp`
- `https://containers.mcp.cloudflare.com/mcp`
- `https://dex.mcp.cloudflare.com/mcp`
- `https://casb.mcp.cloudflare.com/mcp`
- `https://agents.cloudflare.com/mcp`

## Development

```bash
npm install
npm run typecheck
paseo plugin install /absolute/path/to/paseo-cloudflare
paseo plugin reload cloudflare
```
