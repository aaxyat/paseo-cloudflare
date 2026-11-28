# paseo-cloudflare

A [Paseo](https://paseo.sh/) plugin that attaches Cloudflare's MCP server (`https://mcp.cloudflare.com/mcp`) to agent sessions and adds a `/cloudflare` slash command.

## Features

- Settings live at `Settings > Plugins > Cloudflare`. The plugin adds no composer buttons or sidebar items.
- The plugin owns sign-in. It stores one Cloudflare OAuth grant on the Paseo host and reuses it for every provider you configure. That includes providers you add later.
- Tokens refresh when they expire, and the settings screen shows when the current access token expires.
- A host without a browser finishes the same sign-in by pasting the redirect back. You do not need port forwarding.
- Slash commands:
  - `/cloudflare <prompt>` attaches Cloudflare MCP for the active agent, then sends the prompt.
  - `/cloudflare` and `/cloudflare on` attach Cloudflare MCP for the current agent.
  - `/cloudflare off` detaches it from the current agent.
  - `/cloudflare settings` opens the plugin settings screen.
- Automatic attachment uses the provider list in settings (default `antigravity,mistral-vibe`).

## Install

Turn on `Enable plugins` in `Settings > Plugins`, then install from GitHub:

```bash
paseo plugin add git:aaxyat/paseo-cloudflare

# or pin to a release
paseo plugin add git:aaxyat/paseo-cloudflare --ref v0.1.0
```

## Authentication

The default endpoint is the Cloudflare API MCP server. It reaches the whole Cloudflare API through the `search` and `execute` tools, and the developer documentation through `docs`.

1. Open `Settings > Plugins > Cloudflare` and press Sign in.
2. Approve the request in the tab that opens, and choose the account and scopes to grant.
3. The plugin writes the result to `~/.paseo/plugin-auth/cloudflare.json` with mode `0600`, then injects the access token as an `Authorization` header for every target provider.

On a host without a browser, press Sign in and copy the sign-in link. Open that link on another device, approve, then paste the address you land on into `Paste redirect URL or code` and press Finish sign-in. The page will not load because nothing listens on that port. The code in the address is what the plugin needs.

Set `authMode` to `provider` to leave OAuth to each provider. Each provider's MCP client then signs in on its own, and the `mcp-remote` bridge covers clients that speak only stdio:

```bash
npx -y mcp-remote https://mcp.cloudflare.com/mcp
```

For unattended runs, configure a scoped Cloudflare API token in the provider's own MCP settings. The plugin's sign-in stays interactive.

### Other Cloudflare MCP servers

Cloudflare publishes narrower servers as well. Paste one of these into the MCP URL field to use it instead of the API server:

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
