import { is_browser_html_producer, type BrowserHtmlProducer } from "../../internal/browser-html-producer.js";
import type { HsonDataValue } from "../data/hson-data.js";
import type { HsonSchema } from "../schema/hson-schema.js";
import type { CatalogAction, LiveHost, LiveHostActionCatalog, LiveHostApplication, LiveHostApplicationContext, LiveHostHttpMethod,
  LiveHostRequestResult, LiveHostRequestRoute } from "../../types/livehost.types.js";
import { delivery_document_authority, is_delivery_document, select_delivery_document, type DeliveryDocument,
  type HostedDocumentLocus, type SelectedDeliveryDocument } from "../../internal/delivery-document.js";
import { create_application_actions } from "./livehost.actions.js";
import { is_hson_identifier } from "../../core/hson-name.js";
import { register_application_admission, type PresentationAssociation } from "../../internal/application-admission.js";
import type { OrdinaryAccess } from "../../internal/ordinary-hosted-locus.js";

type ResponseHandler = (request: Request, context: LiveHostApplicationContext) => LiveHostRequestResult | Promise<LiveHostRequestResult>;
type RequestHandler = ResponseHandler | BrowserHtmlProducer | DeliveryDocument;
type RequestTuple = readonly [path: string, handle: RequestHandler];

function is_request_handler(value: unknown): value is RequestHandler {
  return typeof value === "function" || is_delivery_document(value);
}

function is_request_tuple(value: unknown): value is RequestTuple {
  return Array.isArray(value) && typeof value[0] === "string" && is_request_handler(value[1]);
}

export type LiveHostCreateInput<A extends LiveHostActionCatalog = LiveHostActionCatalog> = Omit<LiveHostApplication, "dispose"> &
  Partial<Pick<LiveHostApplication, "dispose">> & Readonly<{
    actions?: A;
    /** GET path, authored HTML id, and exported browser frame executable. */
    presentation?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  }>;

function capture_presentation(input: LiveHostCreateInput["presentation"]) {
  if (input === undefined) return undefined;
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Application presentation requires a collection keyed by GET path.");
  }
  const routes = new Map<string, readonly PresentationAssociation[]>();
  for (const [path, entries] of Object.entries(input)) {
    if (!path.startsWith("/") || path.length > 2048 || entries === null || typeof entries !== "object" || Array.isArray(entries)) {
      throw new TypeError("Invalid Application presentation route.");
    }
    const associations = Object.entries(entries);
    if (!associations.length || associations.length > 64 || new Set(associations.map(([, action]) => action)).size !== associations.length) {
      throw new TypeError("Application presentation requires distinct executables for at most 64 roles.");
    }
    routes.set(path, Object.freeze(associations.map(([id, action]) => {
      if (!/^[A-Za-z_$][A-Za-z0-9_$-]{0,127}$/u.test(id) || !is_hson_identifier(action) || action.length > 128) {
        throw new TypeError("Invalid presentation id or executable identifier.");
      }
      return Object.freeze({ id, action });
    })));
  }
  return (path: string) => routes.get(path);
}

const documentRoutes = new WeakMap<LiveHostRequestRoute, DeliveryDocument | true>();
const ordinaryAccess = new WeakMap<LiveHostRequestRoute, OrdinaryAccess>();

/** Internal route binding used to qualify the ordinary authoring contract. */
export function register_ordinary_access(route: LiveHostRequestRoute, access: OrdinaryAccess): void {
  if (!documentRoutes.has(route) || ordinaryAccess.has(route)) throw new TypeError("Ordinary Document access cannot be bound to this route.");
  ordinaryAccess.set(route, Object.freeze({ eventActions: Object.freeze([...access.eventActions]), decide: access.decide }));
}

export function ordinary_route_access(route: LiveHostRequestRoute): OrdinaryAccess | undefined {
  return ordinaryAccess.get(route);
}
type Deliver = (selected: SelectedDeliveryDocument) => Promise<Response>;
type RequestDispatch = (this: LiveHostRequestRoute, request: Request, context: LiveHostApplicationContext, deliver?: Deliver) =>
  Response | Promise<Response>;
const dispatchers = new WeakMap<LiveHostRequestRoute["handle"], RequestDispatch>();

export function dispatch_livehost_request(route: LiveHostRequestRoute, handle: LiveHostRequestRoute["handle"],
  request: Request, context: LiveHostApplicationContext, deliver?: Deliver): Response | Promise<Response> {
  const dispatch = dispatchers.get(handle);
  return dispatch === undefined ? Reflect.apply(handle, route, [request, context])
    : dispatch.call(route, request, context, deliver);
}

function realize_route_result(result: LiveHostRequestResult, deliver?: Deliver): Response | Promise<Response> {
  if (!is_delivery_document(result)) {
    // Web Response adapters may originate in another realm or Fetch implementation.
    if (result && typeof result === "object" && "status" in result && "headers" in result && "body" in result) return result;
    throw new TypeError("LiveHost request handler must return a Response or an original Document.");
  }
  const selected = select_delivery_document(result);
  if (selected.authority === undefined) {
    return new Response(result.render(), { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (deliver === undefined) throw new Error("Authoritative Document delivery requires an admitted hosted request.");
  return deliver(selected);
}

export function ordinary_document_route(route: LiveHostRequestRoute): boolean {
  return documentRoutes.has(route);
}

export function direct_ordinary_document(route: LiveHostRequestRoute): SelectedDeliveryDocument | undefined {
  const direct = documentRoutes.get(route);
  return direct === true || direct === undefined ? undefined : select_delivery_document(direct);
}

export function direct_ordinary_authority(route: LiveHostRequestRoute): HostedDocumentLocus | undefined {
  return direct_ordinary_document(route)?.authority?.();
}

export function is_fixed_ordinary_issuer(route: LiveHostRequestRoute, locus: HostedDocumentLocus): boolean {
  const direct = documentRoutes.get(route);
  return direct !== undefined && direct !== true && delivery_document_authority(direct) === locus;
}

function request_route(method: string, path: string, handler: RequestHandler): LiveHostRequestRoute {
  if (is_browser_html_producer(handler)) {
    return {
      method, path,
      handle() {
        return new Response(handler(), { headers: { "content-type": "text/html; charset=utf-8" } });
      },
    };
  }
  const dispatch: RequestDispatch = function(request, context, deliver) {
    const result = typeof handler === "function" ? Reflect.apply(handler, this, [request, context]) : handler;
    if (result && typeof result === "object" && "then" in result) {
      return Promise.resolve(result).then(value => realize_route_result(value, deliver));
    }
    return realize_route_result(result, deliver);
  };
  const route: LiveHostRequestRoute = { method, path, handle(request, context) { return dispatch.call(this, request, context); } };
  dispatchers.set(route.handle, dispatch);
  if (typeof handler === "function") documentRoutes.set(route, true);
  else if (select_delivery_document(handler).authority !== undefined) documentRoutes.set(route, handler);
  return route;
}

function http_method(method: string, append: (...routes: readonly LiveHostRequestRoute[]) => void): LiveHostHttpMethod {
  function construct(path: string, handle: RequestHandler): LiveHostRequestRoute;
  function construct(route: RequestTuple, ...routes: readonly RequestTuple[]): readonly LiveHostRequestRoute[];
  function construct(...args: unknown[]): LiveHostRequestRoute | readonly LiveHostRequestRoute[] {
    if (typeof args[0] === "string") {
      if (!is_request_handler(args[1])) throw new TypeError("LiveHost route requires a handler or an original Document.");
      const route = request_route(method, args[0], args[1]);
      append(route);
      return route;
    }
    const routes = args.map((entry) => {
      if (!is_request_tuple(entry)) throw new TypeError("LiveHost grouped route must be a [path, handler] tuple.");
      return request_route(method, entry[0], entry[1]);
    });
    append(...routes);
    return routes;
  }
  return construct;
}

// Map the entry properties independently so TypeScript learns the contract
// before contextualizing its callbacks and retains optional property modifiers.
type ActionFields<O> = { [K in keyof O]: { [P in keyof O[K]]: O[K][P] } };
type PresentField<T, K extends string> = {} extends Pick<T, K & keyof T> ? undefined : T[K & keyof T];
type DataSchema = HsonSchema<unknown, "data">;
type Payload<S, R> = HsonDataValue<S extends DataSchema ? S : DataSchema> | (R extends true ? never : undefined);
type ContextualAction<Args> = CatalogAction<Payload<PresentField<Args, "schema">, PresentField<Args, "required">>>;
type ContextualActions<O> = { [K in keyof O]: ContextualAction<PresentField<O[K], "args">> };
type ForwardedActions<O> = {
  [K in keyof O]: ContextualActions<O>[K] | (CatalogAction extends O[K] ? O[K] : never);
};
type InvocationEntry<D extends CatalogAction> = (D extends { target: "host" }
  ? { target: "host"; handler: () => ReturnType<D["handler"]> } : { target: "locus"; handler: () => void })
  & (D extends { args: { required: true } } ? { args: { required: true } } : {});
function create<const O extends object, const A extends ContextualActions<O>>(
  input: Omit<LiveHostCreateInput, "actions"> & { actions: A & ActionFields<O> & Record<string, unknown> },
): LiveHost<{ [K in keyof A]: InvocationEntry<A[K]> }>;
// A pretyped input can omit actions. Forward opaque catalog entries and
// validate concrete entries even when their names are computed strings.
function create<const A extends LiveHostActionCatalog = {}, const O extends object = Record<string, unknown>>(
  input: LiveHostCreateInput<A> & { actions?: ActionFields<O> & ForwardedActions<O> },
): LiveHost<A>;
function create<const A extends LiveHostActionCatalog>(input: LiveHostCreateInput<A>): LiveHost<A> {
  let requests: LiveHostRequestRoute[] | undefined;
  for (const route of input.requests ?? []) (requests ??= []).push(route);
  let ready = input.ready?.bind(input);
  let disposeResources = input.dispose?.bind(input);
  const presentation = capture_presentation(input.presentation);
  const admission = new AbortController();
  const actions = create_application_actions(input.name, input.actions, async () => {
    const release = disposeResources;
    disposeResources = undefined;
    ready = undefined;
    await release?.();
  }, admission);
  function add(...routes: readonly LiveHostRequestRoute[]): void {
    if (routes.length !== 0) (requests ??= []).push(...routes);
  }
  const application: LiveHost<A> = {
    name: input.name,
    get requests() { return requests ??= []; },
    ...(input.connections === undefined ? {} : { connections: [...input.connections] }),
    ...(ready === undefined ? {} : { ready: () => ready?.() ?? false }),
    ...actions.public,
    add,
    GET: http_method("GET", add),
    POST: http_method("POST", add),
    PUT: http_method("PUT", add),
    DELETE: http_method("DELETE", add),
  };
  register_application_admission(application, { signal: admission.signal, requests: () => requests,
    ...(presentation === undefined ? {} : { presentation }), soleLocus: actions.soleLocus, bindDeliveryLocus: actions.bindDeliveryLocus,
    invokeOnDocument: actions.invokeOnDocument, afterDrain: actions.afterDrain });
  return application;
}

export const hsonLiveHost = Object.freeze({
  create,
});
