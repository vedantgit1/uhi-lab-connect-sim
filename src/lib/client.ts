// Calls the mock UHI API routes. Falls back to the same engine in the browser ONLY
// when the server cannot answer (network error, or a 5xx), so the demo survives a
// cold or broken deployment. A 4xx means the request itself was wrong: that is
// thrown as a UhiError with the server's error code, never hidden by the fallback.

export class UhiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly issues?: unknown,
  ) {
    super(code);
    this.name = "UhiError";
  }
}

async function local<T>(action: string, body: object): Promise<T> {
  const { dispatch } = await import("./uhi/dispatch");
  return dispatch(action, body as Record<string, unknown>) as T;
}

export async function uhi<T>(action: string, body: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/uhi/${encodeURIComponent(action)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return local<T>(action, body); // network error
  }
  if (res.status >= 500) return local<T>(action, body);
  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    let issues: unknown;
    try {
      const j = (await res.json()) as { error?: { code?: unknown; issues?: unknown } };
      if (typeof j?.error?.code === "string") code = j.error.code;
      issues = j?.error?.issues;
    } catch {
      // non-JSON error body: keep the HTTP code
    }
    throw new UhiError(code, res.status, issues);
  }
  return (await res.json()) as T;
}
