import { createHash, randomBytes } from "node:crypto";
import { DEFAULT_PORT } from "./config.ts";

// OAuth 2.0 authorization code flow with PKCE (user context).
export const REDIRECT_URI = `http://127.0.0.1:${DEFAULT_PORT}/api/auth/callback`;
export const SCOPES = "tweet.read tweet.write users.read like.read like.write offline.access";

export const random = () => randomBytes(32).toString("base64url");
export const challenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export function authorizeUrl(clientId: string, state: string, verifier: string) {
  const url = new URL("https://x.com/i/oauth2/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
    code_challenge: challenge(verifier),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}
