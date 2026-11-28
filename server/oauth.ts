import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  auth,
  type OAuthClientProvider,
} from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { startCallbackServer, type CallbackServer } from "./callback";

let activeCallback: CallbackServer | null = null;

const CLIENT_NAME = "Paseo";
const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000;
const PLACEHOLDER_REDIRECT = "http://127.0.0.1:0/callback";

interface StoredState {
  clientInformation?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
  codeVerifier?: string;
  oauthState?: string;
  pendingRedirectUrl?: string;
  obtainedAt?: number;
}

export interface AuthStatus {
  signedIn: boolean;
  expiresAt: string | null;
  scope: string | null;
}

export interface SignInResult {
  status: "authorized" | "redirected" | "error";
  authorizationUrl: string | null;
  message: string | null;
}

function stateDirectory(): string {
  return path.join(process.env.PASEO_HOME ?? path.join(os.homedir(), ".paseo"), "plugin-auth");
}

function stateFile(storageId: string): string {
  return path.join(stateDirectory(), `${storageId}.json`);
}

function readState(storageId: string): StoredState {
  try {
    const parsed: unknown = JSON.parse(readFileSync(stateFile(storageId), "utf8"));
    return parsed && typeof parsed === "object" ? (parsed as StoredState) : {};
  } catch {
    return {};
  }
}

function writeState(storageId: string, state: StoredState): void {
  const directory = stateDirectory();
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  writeFileSync(stateFile(storageId), `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

interface ProviderOptions {
  storageId: string;
  redirectUrl: string;
  onAuthorizationUrl?: (url: URL) => void;
}

function createProvider({ storageId, redirectUrl, onAuthorizationUrl }: ProviderOptions): OAuthClientProvider {
  const read = () => readState(storageId);
  const patch = (next: Partial<StoredState>) => {
    writeState(storageId, { ...read(), ...next });
  };

  return {
    get redirectUrl() {
      return redirectUrl;
    },
    get clientMetadata(): OAuthClientMetadata {
      return {
        client_name: CLIENT_NAME,
        redirect_uris: [redirectUrl],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      };
    },
    clientInformation: () => read().clientInformation,
    saveClientInformation: (clientInformation) => {
      patch({ clientInformation });
    },
    tokens: () => read().tokens,
    saveTokens: (tokens) => {
      patch({ tokens, obtainedAt: Date.now() });
    },
    state: () => {
      const value = randomUUID();
      patch({ oauthState: value });
      return value;
    },
    saveCodeVerifier: (codeVerifier) => {
      patch({ codeVerifier });
    },
    codeVerifier: () => {
      const { codeVerifier } = read();
      if (!codeVerifier) {
        throw new Error("No PKCE verifier stored for this sign-in attempt");
      }
      return codeVerifier;
    },
    redirectToAuthorization: (url) => {
      onAuthorizationUrl?.(url);
    },
    invalidateCredentials: (scope) => {
      const state = read();
      if (scope === "all") {
        writeState(storageId, {});
        return;
      }
      const next = { ...state };
      if (scope === "client") delete next.clientInformation;
      if (scope === "tokens") delete next.tokens;
      if (scope === "verifier") delete next.codeVerifier;
      writeState(storageId, next);
    },
  };
}

function openInBrowser(url: URL): void {
  const target = url.href;
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [target]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", target]]
        : ["xdg-open", [target]];
  execFile(command, args, (error) => {
    if (error) {
      console.error(`[auth] Could not open a browser automatically: ${error.message}`);
    }
  });
}

export function readStatus(storageId: string): AuthStatus {
  const { tokens, obtainedAt } = readState(storageId);
  if (!tokens?.access_token) {
    return { signedIn: false, expiresAt: null, scope: null };
  }
  const expiresAt =
    typeof tokens.expires_in === "number" && typeof obtainedAt === "number"
      ? new Date(obtainedAt + tokens.expires_in * 1000).toISOString()
      : null;
  return { signedIn: true, expiresAt, scope: tokens.scope ?? null };
}

/** Returns a usable access token, refreshing it first when the stored one expired. */
export async function accessToken(storageId: string, serverUrl: string): Promise<string | undefined> {
  if (!readState(storageId).tokens) {
    return undefined;
  }
  const provider = createProvider({ storageId, redirectUrl: PLACEHOLDER_REDIRECT });
  try {
    const result = await auth(provider, { serverUrl });
    if (result !== "AUTHORIZED") {
      return undefined;
    }
    return readState(storageId).tokens?.access_token;
  } catch (error) {
    console.error(`[auth] Token refresh failed: ${(error as Error).message}`);
    return undefined;
  }
}

export async function signIn(storageId: string, serverUrl: string): Promise<SignInResult> {
  if (await accessToken(storageId, serverUrl)) {
    return { status: "authorized", authorizationUrl: null, message: null };
  }

  activeCallback?.close();
  const callback = await startCallbackServer();
  activeCallback = callback;
  writeState(storageId, { ...readState(storageId), pendingRedirectUrl: callback.redirectUrl });
  let publishUrl: (url: URL) => void = () => {};
  const authorizationUrl = new Promise<URL>((resolve) => {
    publishUrl = resolve;
  });

  const provider = createProvider({
    storageId,
    redirectUrl: callback.redirectUrl,
    onAuthorizationUrl: publishUrl,
  });

  const flow = (async () => {
    const first = await auth(provider, { serverUrl });
    if (first === "AUTHORIZED") {
      return;
    }
    const { code, state } = await Promise.race([
      callback.waitForCallback,
      new Promise<never>((_, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Timed out waiting for the authorization redirect")),
          SIGN_IN_TIMEOUT_MS,
        );
        timer.unref();
      }),
    ]);
    const expectedState = readState(storageId).oauthState;
    if (expectedState && state !== expectedState) {
      throw new Error("Authorization state did not match this sign-in attempt");
    }
    await auth(provider, { serverUrl, authorizationCode: code });
  })();
  flow.catch((error: unknown) => {
    console.error(`[auth] Sign-in failed: ${(error as Error).message}`);
  });

  const outcome = await Promise.race([
    authorizationUrl.then((url) => ({ kind: "redirect" as const, url })),
    flow.then(
      () => ({ kind: "authorized" as const }),
      (error: unknown) => ({ kind: "error" as const, error }),
    ),
  ]);

  if (outcome.kind === "authorized") {
    callback.close();
    return { status: "authorized", authorizationUrl: null, message: null };
  }

  if (outcome.kind === "error") {
    callback.close();
    return {
      status: "error",
      authorizationUrl: null,
      message: (outcome.error as Error).message,
    };
  }

  openInBrowser(outcome.url);
  flow
    .catch(() => {})
    .finally(() => {
      callback.close();
      if (activeCallback === callback) {
        activeCallback = null;
      }
    });

  return { status: "redirected", authorizationUrl: outcome.url.href, message: null };
}

export interface ParsedRedirect {
  code?: string;
  state?: string;
  error?: string;
}

/**
 * Accepts the full redirect URL from a browser that could not reach the loopback
 * listener, a bare `?code=...&state=...` query, or a bare authorization code.
 */
export function parseRedirect(pasted: string): ParsedRedirect {
  const value = pasted.trim();
  if (!value) {
    return {};
  }

  try {
    const url = new URL(value);
    return {
      code: url.searchParams.get("code") ?? undefined,
      state: url.searchParams.get("state") ?? undefined,
      error:
        url.searchParams.get("error_description") ??
        url.searchParams.get("error") ??
        undefined,
    };
  } catch {
    // Not a URL: fall through to a query string or a bare code.
  }

  if (value.includes("=")) {
    const query = value.includes("?") ? value.slice(value.indexOf("?") + 1) : value;
    const params = new URLSearchParams(query);
    return {
      code: params.get("code") ?? undefined,
      state: params.get("state") ?? undefined,
      error: params.get("error_description") ?? params.get("error") ?? undefined,
    };
  }

  return { code: value };
}

export interface CompleteSignInResult {
  status: "authorized" | "error";
  message: string | null;
}

/** Finishes a sign-in that started elsewhere, such as on a headless host. */
export async function completeSignIn(
  storageId: string,
  serverUrl: string,
  pasted: string,
): Promise<CompleteSignInResult> {
  const parsed = parseRedirect(pasted);
  if (parsed.error) {
    return { status: "error", message: `The provider returned: ${parsed.error}` };
  }
  if (!parsed.code) {
    return { status: "error", message: "No authorization code found in the pasted value" };
  }

  const state = readState(storageId);
  if (parsed.state && state.oauthState && parsed.state !== state.oauthState) {
    return {
      status: "error",
      message: "That redirect belongs to a different sign-in attempt. Press Sign in again.",
    };
  }
  if (!state.pendingRedirectUrl) {
    return {
      status: "error",
      message: "Press Sign in first, then paste the redirect this attempt produced.",
    };
  }

  // The token exchange must repeat the redirect_uri used at authorize time.
  const provider = createProvider({ storageId, redirectUrl: state.pendingRedirectUrl });
  try {
    await auth(provider, { serverUrl, authorizationCode: parsed.code });
  } catch (error) {
    return { status: "error", message: (error as Error).message };
  }

  activeCallback?.close();
  activeCallback = null;
  const next = readState(storageId);
  delete next.pendingRedirectUrl;
  delete next.oauthState;
  delete next.codeVerifier;
  writeState(storageId, next);

  return { status: "authorized", message: null };
}

export function signOut(storageId: string): AuthStatus {
  writeState(storageId, {});
  return { signedIn: false, expiresAt: null, scope: null };
}
