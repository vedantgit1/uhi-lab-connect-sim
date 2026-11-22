// Validates a request body with zod, then runs the engine. Used by the API route and the
// browser's network-failure fallback only, so pages that just run the engine skip zod.
import { computeFlags } from "./flags";
import { confirm, init, linkReport, runScenario, search, select, status } from "./gateway";
import { isDispatchAction, parseBody, UhiUnknownActionError, UhiValidationError, type DispatchAction, type ParsedBody } from "./schemas";

function parsed<A extends DispatchAction>(action: A, body: unknown): ParsedBody<A> {
  const r = parseBody(action, body);
  if (!r.ok) throw new UhiValidationError(r.issues);
  return r.data;
}

/**
 * Validates `body` against the action's zod schema, then runs the engine.
 * Throws UhiUnknownActionError or UhiValidationError (no input values in either).
 */
export function dispatch(action: string, body: Record<string, unknown>): unknown {
  if (!isDispatchAction(action)) throw new UhiUnknownActionError();
  switch (action) {
    case "search":
      return search(parsed("search", body));
    case "select":
      return select(parsed("select", body));
    case "init":
      return init(parsed("init", body));
    case "confirm":
      return confirm(parsed("confirm", body));
    case "status":
      return status(parsed("status", body));
    case "scenario": {
      const b = parsed("scenario", body);
      return runScenario(b.id, b.now);
    }
    case "flags":
      return computeFlags(new Date(parsed("flags", body).now));
    case "link":
      return linkReport(parsed("link", body));
  }
}
