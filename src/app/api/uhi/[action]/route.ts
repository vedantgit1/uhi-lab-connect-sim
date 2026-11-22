// Mock UHI endpoints: POST /api/uhi/{search|select|init|confirm|status|scenario}.
// Stateless: each call returns the ACK/callback payloads and plain-English log lines.
import { dispatch } from "@/lib/uhi/gateway";

const ALLOWED = new Set(["search", "select", "init", "confirm", "status", "scenario"]);

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!ALLOWED.has(action)) {
    return Response.json({ error: { type: "CORE-ERROR", code: "UNSUPPORTED_ACTION" } }, { status: 404 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: { type: "JSON-SCHEMA-ERROR", code: "BAD_JSON" } }, { status: 400 });
  }
  if (typeof body.now !== "string") body.now = new Date().toISOString();
  try {
    return Response.json(dispatch(action, body));
  } catch (e) {
    return Response.json({ error: { type: "CORE-ERROR", code: "BAD_REQUEST", message: String(e) } }, { status: 400 });
  }
}
