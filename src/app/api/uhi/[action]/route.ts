// Mock UHI endpoints: POST /api/uhi/{search|select|init|confirm|status|scenario|flags|link}.
// Stateless: each call returns the ACK/callback payloads and plain-English log lines.
//
// Hardening: unknown action -> 404; body over 16 KB -> 413; body must be a JSON
// object -> 400; zod validation -> 400 with issues (paths and messages only, never
// input values); anything else -> 500 with a request id. No stack text is returned.
// Relative imports (not "@/") so vitest can import this handler without a path alias.
import { dispatch } from "../../../../lib/uhi/dispatch";
import { idSource } from "../../../../lib/uhi/rng";
import { isDispatchAction, parseBody, UhiValidationError, type SchemaIssue } from "../../../../lib/uhi/schemas";

const MAX_BODY_BYTES = 16 * 1024;

const json = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });

const badRequest = (code: string, issues?: SchemaIssue[]) =>
  json({ error: { type: "JSON-SCHEMA-ERROR", code, ...(issues ? { issues } : {}) } }, 400);

let requestCounter = 0;
const newRequestId = (action: string) => idSource("req", action, Date.now(), ++requestCounter).rid("req");

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!isDispatchAction(action)) {
    return json({ error: { type: "CORE-ERROR", code: "UNSUPPORTED_ACTION" } }, 404);
  }

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return json({ error: { type: "CORE-ERROR", code: "PAYLOAD_TOO_LARGE", limitBytes: MAX_BODY_BYTES } }, 413);
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    return badRequest("BAD_JSON");
  }
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return json({ error: { type: "CORE-ERROR", code: "PAYLOAD_TOO_LARGE", limitBytes: MAX_BODY_BYTES } }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return badRequest("BAD_JSON");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return badRequest("BODY_NOT_OBJECT");
  }
  const obj = body as Record<string, unknown>;
  if (obj.now === undefined) obj.now = new Date().toISOString();

  const checked = parseBody(action, obj);
  if (!checked.ok) return badRequest("BAD_REQUEST", checked.issues);

  try {
    return json(dispatch(action, obj), 200);
  } catch (e) {
    if (e instanceof UhiValidationError) return badRequest("BAD_REQUEST", e.issues);
    const requestId = newRequestId(action);
    console.error(`[uhi] ${requestId} action=${action} failed`, e);
    return json({ error: { type: "CORE-ERROR", code: "INTERNAL", requestId } }, 500);
  }
}
