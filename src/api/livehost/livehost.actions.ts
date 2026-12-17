import { qualifyExecutableSignature, type ExecutableSignature } from "../../internal/executable-signature.js";
import { admit_data_input, type HsonDataValue } from "../data/hson-data.js";
import { is_hson_identifier } from "../../core/hson-name.js";
import { is_locus_document_action_name } from "../locus/locus.document-actions.js";
import { action_args_error, action_event_arguments, capture_action_args, capture_action_signature, type ActionArgsInput } from "../../internal/action-args.js";
import { locus_application_port, type LocusApplicationBinding, type LocusApplicationPort,
  type PreparedLocusAction } from "../../internal/application-actions.js";
import { select_delivery_document, type DeliveryDocument, type HostedDocumentLocus,
  type SelectedDeliveryDocument } from "../../internal/delivery-document.js";
import type { LiveHost, LiveHostActionCatalog, LiveHostActionContext } from "../../types/livehost.types.js";
import type { Locus, LocusActionTerminalOutcome } from "../../types/locus.types.js";
type CapturedAction = Readonly<{ kind: "host"; run: (payload: HsonDataValue | undefined) => unknown }>
  | Readonly<{ kind: "local"; handler: Extract<LiveHostActionCatalog[string], { target: "local" }>["handler"]; signature?: ExecutableSignature }>
  | Readonly<{ kind: "locus"; prepare: (payload: HsonDataValue | undefined) => PreparedLocusAction }>;

function capture_actions(entries: LiveHostActionCatalog | undefined, context: LiveHostActionContext): Map<string, CapturedAction> {
  if (entries === undefined) return new Map();
  if (entries === null || typeof entries !== "object" || Array.isArray(entries)) {
    throw new TypeError("Application actions must be a keyed collection.");
  }
  const catalog = new Map<string, CapturedAction>();
  for (const [name, entry] of Object.entries(entries)) {
    if (!is_hson_identifier(name) || is_locus_document_action_name(name)) {
      throw new TypeError(`Invalid or reserved Application Action name ${JSON.stringify(name)}.`);
    }
    if (entry === null || typeof entry !== "object" || !Object.hasOwn(entry, "handler") || !Object.hasOwn(entry, "target")) {
      throw new TypeError(`Application Action ${JSON.stringify(name)} requires an executable handler.`);
    }
    const { target, handler } = entry;
    const authority = Object.hasOwn(entry, "authority") ? entry.authority : undefined;
    const authorize = Object.hasOwn(entry, "authorize") ? entry.authorize : undefined;
    const args = Object.hasOwn(entry, "args") ? entry.args : undefined;
    if (target === "local" && typeof handler === "function" && args === undefined && authorize === undefined && authority === undefined) {
      const signature = entry.signature === undefined ? undefined : structuredClone(entry.signature);
      if (signature !== undefined) qualifyExecutableSignature(signature);
      catalog.set(name, { kind: "local", handler, signature });
      continue;
    }
    if (target !== "host" || typeof handler !== "function" || (authority !== undefined && authority !== "locus")
      || (authorize !== undefined && (authority !== "locus" || typeof authorize !== "function"))) {
      throw new TypeError(`Invalid Application Action definition ${JSON.stringify(name)}.`);
    }
    const label = `Application Action ${JSON.stringify(name)}`;
    const contract = capture_action_args(args === undefined ? undefined : { args }, label, "Application Action");
    const signature = capture_action_signature(entry.signature);
    function validate(payload: HsonDataValue | undefined): void {
      const error = action_args_error(contract, payload, label);
      if (error !== undefined) throw new TypeError(error);
    }
    if (authority === undefined) {
      catalog.set(name, { kind: "host", run(payload) {
        payload = action_event_arguments(payload, signature, signature !== undefined);
        validate(payload);
        return Reflect.apply(handler, undefined, [context, payload]);
      } });
    } else {
      catalog.set(name, { kind: "locus", prepare(payload) {
        payload = action_event_arguments(payload, signature);
        validate(payload);
        // The captured handler and policy share the one exact, qualified argument value.
        return {
          run: locus => Reflect.apply(handler, undefined, [locus, payload]),
          ...(authorize === undefined ? {} : { authorize: authorization => Reflect.apply(authorize, undefined, [authorization, payload]) }),
        };
      } });
    }
  }
  return catalog;
}

/** Application admission, captured definitions, and the exact work to drain on close. */
export function create_application_actions<A extends LiveHostActionCatalog>(
  applicationName: string,
  entries: A | undefined,
  disposeResources: (() => void | Promise<void>) | undefined,
  admission: AbortController,
): Readonly<{
  public: Pick<LiveHost<A>, "actions" | "bind" | "dispose">;
  soleLocus(): Locus | undefined;
  bindDeliveryLocus(locus: Locus): void;
  localQuerySignature(name: string): ExecutableSignature | undefined;
  localActions(): ReadonlyMap<string, Extract<CapturedAction, { kind: "local" }>["handler"]>;
  invokeOnDocument(document: DeliveryDocument, name: string, input?: ActionArgsInput): Promise<LocusActionTerminalOutcome>;
  afterDrain(release: () => void): () => void;
}> {
  const catalog = capture_actions(entries, Object.freeze({ applicationName }));
  const bindings = new Map<HostedDocumentLocus, { locus: Locus; port: LocusApplicationPort; release: () => void }>();
  const active = new Set<Promise<void>>();
  let releases: Set<() => void> | undefined;
  let disposed: Promise<void> | undefined;

  function assertAccepting(): void {
    if (admission.signal.aborted) throw new Error("The Application has closed Action admission.");
  }

  function track(): () => void {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    active.add(pending);
    return () => { active.delete(pending); finish(); };
  }

  const binding: LocusApplicationBinding = {
    applicationIdentity: admission.signal,
    accepting: () => !admission.signal.aborted,
    track,
    resolve(name) {
      const entry = catalog.get(name);
      return entry?.kind === "locus" ? entry.prepare : undefined;
    },
  };

  async function invokeOn(locus: HostedDocumentLocus, name: string, input?: ActionArgsInput,
    selected?: SelectedDeliveryDocument): Promise<LocusActionTerminalOutcome> {
    assertAccepting();
    const target = bindings.get(locus);
    if (target === undefined) throw new Error("The Locus is not bound to this Application.");
    const prepare = binding.resolve(name);
    if (prepare === undefined) throw new Error(`Unknown Locus Action ${JSON.stringify(name)}.`);
    const release = track();
    try {
      const action = prepare(input === undefined ? undefined : admit_data_input(input));
      assertAccepting();
      return await target.port.invoke(action, selected);
    } finally { release(); }
  }

  function bind(locus: Locus): void {
    const port = locus_application_port(locus);
    if (port === undefined) throw new TypeError("Application Actions require a concrete Locus.");
    bindings.set(locus, { locus, port, release: port.bind(binding, () => { bindings.delete(locus); }) });
  }

  const publicActions: Pick<LiveHost<A>, "actions" | "bind" | "dispose"> = {
    bind(locus) { assertAccepting(); bind(locus); },
    actions: {
      invoke(name, ...[input]) {
        // `name` selects one captured definition, whose initial handler type owns the return type.
        return (async () => {
          assertAccepting();
          const entry = catalog.get(name);
          if (entry?.kind !== "host") throw new Error(`Unknown host Action ${JSON.stringify(name)}.`);
          const release = track();
          try {
            const payload = input === undefined ? undefined : admit_data_input(input);
            assertAccepting();
            return await entry.run(payload);
          } finally { release(); }
        })() as Promise<Awaited<ReturnType<A[typeof name]["handler"]>>>;
      },
      invokeOn: (locus, name, ...[input]: [ActionArgsInput?]) => invokeOn(locus, name, input),
    },
    dispose() {
      if (disposed !== undefined) return disposed;
      disposed = Promise.all(active).then(async () => {
        const failures: unknown[] = [];
        catalog.clear();
        if (releases !== undefined) {
          for (const release of releases) {
            try { release(); } catch (cause) { failures.push(cause); }
          }
          releases = undefined;
        }
        for (const { release } of bindings.values()) {
          try { release(); } catch (cause) { failures.push(cause); }
        }
        bindings.clear();
        try { await disposeResources?.(); } catch (cause) { failures.push(cause); }
        if (failures.length === 1) throw failures[0];
        if (failures.length > 1) throw new AggregateError(failures, "Application cleanup failed.");
      });
      admission.abort();
      return disposed;
    },
  };
  return {
    public: publicActions,
    soleLocus: () => bindings.size === 1 ? bindings.values().next().value?.locus : undefined,
    bindDeliveryLocus: bind,
    localQuerySignature(name) {
      const action = catalog.get(name);
      return action?.kind === "local" && action.signature !== undefined ? structuredClone(action.signature) : undefined;
    },
    localActions: () => new Map([...catalog].flatMap(([name, action]) =>
      action.kind === "local" ? [[name, action.handler] as const] : [])),
    async invokeOnDocument(document, name, input) {
      assertAccepting();
      const selected = select_delivery_document(document);
      const issuer = selected.authority?.();
      if (issuer === undefined) throw new Error("The selected Document has no issuing Locus.");
      return invokeOn(issuer, name, input, selected);
    },
    afterDrain(release) {
      assertAccepting();
      (releases ??= new Set()).add(release);
      return () => { releases?.delete(release); };
    },
  };
}
