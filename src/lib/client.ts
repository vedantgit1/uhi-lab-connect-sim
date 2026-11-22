// Calls the mock UHI API routes. If the network call fails, it runs the same
// engine in the browser so the demo never breaks mid-review.

export async function uhi<T>(action: string, body: object): Promise<T> {
  try {
    const res = await fetch(`/api/uhi/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } catch {
    const { dispatch } = await import("./uhi/gateway");
    return dispatch(action, body as Record<string, unknown>) as T;
  }
}
