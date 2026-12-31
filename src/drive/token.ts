/** The access token, from the site's own login service. Kept in memory only, never stored and never logged. */
/** `folder`: the login service can open Google's chooser of folders. */
export type Token = { accessToken: string; expiresAt: number; email: string; folder?: boolean };

export class TokenError extends Error {
  constructor(readonly kind: "signed-out" | "unavailable" | "not-configured") {
    super(kind === "signed-out" ? "Reconnect Google Drive." : "Sign-in is not available just now.");
  }
}

/** What both of the service's POSTs ask for. */
export const AUTH_POST = { method: "POST", headers: { "X-Writing-Software": "1" } } as const;
const EARLY_MS = 60_000;
/** Longer than this and the request is given up, so that a sign-out waiting for it does not hang. */
const ASK_MS = 20_000;

export function tokenSource(fetcher: typeof fetch = (...a) => fetch(...a), now: () => number = Date.now) {
  let held: Token | null = null;
  let asking: Promise<Token> | null = null;
  let turn = 0;
  let closed = false;
  const over = () => Promise.reject<Token>(new TokenError("signed-out"));

  async function ask(): Promise<Token> {
    const mine = turn;
    let response: Response;
    let body: Partial<Token> | null = null;
    try {
      response = await fetcher("/auth/token", { ...AUTH_POST, signal: AbortSignal.timeout(ASK_MS) });
      if (response.ok) body = await response.json();
    } catch {
      throw new TokenError("unavailable");
    }
    if (response.status === 401) throw new TokenError("signed-out");
    if (response.status === 503) throw new TokenError("not-configured");
    if (typeof body?.accessToken !== "string" || typeof body.expiresAt !== "number" || typeof body.email !== "string")
      throw new TokenError("unavailable");
    // Signed out while it was on its way: it is not used.
    if (mine !== turn) return over();
    return (held = body as Token);
  }

  return {
    /** One request at a time; `fresh` when Drive has refused the one in hand. */
    get(fresh = false): Promise<Token> {
      if (closed) return over();
      if (!fresh && held && held.expiresAt - now() > EARLY_MS) return Promise.resolve(held);
      asking ??= ask().finally(() => (asking = null));
      return asking;
    },
    /**
     * For a sign-out: nothing is held or asked from now on, and a request on its way is waited for, since its answer
     * renews the login's cookie.
     */
    async shut(): Promise<void> {
      closed = true;
      turn += 1;
      held = null;
      await asking?.catch(() => {});
    },
    reopen(): void {
      closed = false;
    },
  };
}
