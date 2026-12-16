import { application_hosting, type PresentationAssociation } from "../../../internal/application-admission.js";
import { browserLocalPlan, isBrowserPresentationPlan } from "../../../internal/browser-local-plan.js";
import { is_Node } from "../../../core/node-guards.js";
import type { HsonNode } from "../../../core/types.js";
import { locus_map_internal } from "../../../internal/governor-maps.js";
import type { LiveHostApplication } from "../../../types/livehost.types.js";
import { internal_livemap_aggregate_authority } from "../../livemap/livemap.internal.js";
import type { BrowserLocalPlan } from "../../locus/closed/closed-publication.types.js";
import { direct_ordinary_document, ordinary_route_access } from "../livehost.facade.js";

function eligible_roles(root: HsonNode, requested: readonly PresentationAssociation[]) {
  const ids = new Set(requested.map(({ id }) => id));
  const matches = new Map<string, HsonNode>();
  const pending = [root];
  for (const node of pending) {
    const id = node.$_attrs?.id;
    if (typeof id === "string" && ids.has(id)) {
      if (matches.has(id)) throw new Error(`Ambiguous presentation id ${JSON.stringify(id)}.`);
      matches.set(id, node);
    }
    for (const child of node.$_content) if (is_Node(child)) pending.push(child);
  }
  return requested.map(({ id, action }) => {
    const role = matches.get(id);
    if (role === undefined || !/^(?:h[1-6]|p|div)$/u.test(role.$_tag)) {
      throw new Error(`Presentation id ${JSON.stringify(id)} requires a supported HTML text role.`);
    }
    return {
      name: action, initial: true, previous: true,
      source: { id, tag: role.$_tag, namespace: "html", value: "text", operation: "frame" },
    };
  });
}

/** Build input for one reviewed deployable receiver from its ordinary Application route. */
export function hosted_presentation_plan(application: LiveHostApplication, path: string, receiver: string, applicationDigest: string): BrowserLocalPlan {
  const owner = application_hosting(application);
  const associations = owner?.presentation?.(path);
  const route = owner?.requests()?.find(candidate => candidate.method.toUpperCase() === "GET" && candidate.path === path);
  const selected = route === undefined || ordinary_route_access(route) !== undefined ? undefined : direct_ordinary_document(route);
  const locus = selected?.authority?.();
  if (selected === undefined || locus === undefined || associations === undefined) {
    throw new Error("Hosted presentation requires an authored association on a direct authoritative GET route.");
  }
  const aggregate = internal_livemap_aggregate_authority(locus_map_internal(locus));
  const [document] = aggregate.captureSelectedLibraries([selected.name], false, true).libraries;
  if (document?.name !== selected.name) throw new Error("Hosted presentation Document is unavailable.");
  return browserLocalPlan({
    abi: 2, receiver, application: applicationDigest, route: path, document: selected.name,
    maintained: [[], [[[], ["literal", "null"], null]], [], [], false, []],
    definitions: [...new Set(associations.map(({ action }) => action))]
      .map(name => ({ name, version: "frame", capabilities: [], bindings: [], reads: [] })),
    observations: eligible_roles(document.root, associations),
    extraction: [],
  });
}

/** Match the immutable delivery offer to the Application actually admitted by the host. */
export function validate_authored_presentation(associations: readonly PresentationAssociation[] | undefined,
  plan: BrowserLocalPlan | undefined, independent: boolean): void {
  if (associations === undefined && !independent) return;
  if (!associations || !isBrowserPresentationPlan(plan) || associations.length !== plan.observations.length
    || associations.some(({ id, action }, index) => {
      const { name, source, initial, previous } = plan.observations[index];
      return name !== action || source.id !== id || source.operation !== "frame" || source.value !== "text"
        || source.namespace !== "html" || !initial || !previous;
    })) {
    throw new Error("Hosted presentation differs from the authored Application route.");
  }
}
