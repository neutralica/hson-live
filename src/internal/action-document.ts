import type { LiveHostActionAuthorizationContext } from "../types/livehost.types.js";
import type { LocusActionContext } from "../types/locus.types.js";

type ActionContext = LiveHostActionAuthorizationContext | LocusActionContext;
type ActionDocument = Readonly<{ name: string }>;
const documents = new WeakMap<ActionContext, Readonly<{ document: ActionDocument; current?: () => boolean }>>();

/** Server-only access during the qualified policy or handler callback. */
export function action_document(context: ActionContext): ActionDocument | undefined {
  const entry = documents.get(context);
  return entry?.current?.() !== false ? entry?.document : undefined;
}

export async function with_action_document<T>(context: ActionContext, name: string, run: () => T,
  current?: () => boolean): Promise<Awaited<T>> {
  documents.set(context, { document: Object.freeze({ name }), current });
  try { return await run(); }
  finally { documents.delete(context); }
}
