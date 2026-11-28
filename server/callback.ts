import http from "node:http";
import type { AddressInfo } from "node:net";

export const CALLBACK_PATH = "/callback";

export interface CallbackResult {
  code: string;
  state: string | null;
}

export interface CallbackServer {
  port: number;
  redirectUrl: string;
  waitForCallback: Promise<CallbackResult>;
  close: () => void;
}

const DONE_PAGE = `<!doctype html><meta charset="utf-8"><title>Paseo</title>
<body style="font:16px system-ui;padding:3rem;max-width:32rem">
<h1 style="font-size:1.25rem">Signed in</h1>
<p>You can close this tab and return to Paseo.</p>`;

const FAIL_PAGE = `<!doctype html><meta charset="utf-8"><title>Paseo</title>
<body style="font:16px system-ui;padding:3rem;max-width:32rem">
<h1 style="font-size:1.25rem">Sign-in failed</h1>
<p>The provider did not return an authorization code. Return to Paseo and try again.</p>`;

/**
 * Loopback listener for the OAuth redirect. Binds an ephemeral 127.0.0.1 port so
 * concurrent sign-ins on other hosts cannot collide.
 */
export async function startCallbackServer(): Promise<CallbackServer> {
  let resolveCallback: (result: CallbackResult) => void = () => {};
  let rejectCallback: (error: Error) => void = () => {};
  const waitForCallback = new Promise<CallbackResult>((resolve, reject) => {
    resolveCallback = resolve;
    rejectCallback = reject;
  });

  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname !== CALLBACK_PATH) {
      response.writeHead(404).end("Not found");
      return;
    }

    const error = url.searchParams.get("error");
    const code = url.searchParams.get("code");
    if (error || !code) {
      response.writeHead(400, { "content-type": "text/html; charset=utf-8" }).end(FAIL_PAGE);
      rejectCallback(new Error(error ?? "No authorization code in the redirect"));
      return;
    }

    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(DONE_PAGE);
    resolveCallback({ code, state: url.searchParams.get("state") });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const port = (server.address() as AddressInfo).port;

  return {
    port,
    redirectUrl: `http://127.0.0.1:${port}${CALLBACK_PATH}`,
    waitForCallback,
    close: () => {
      server.close();
      server.closeAllConnections?.();
    },
  };
}
