import type { ExecutableSignature } from "../internal/executable-signature.js";
import type { HsonDataInput, HsonDataValue } from "../api/data/hson-data.js";
import type { HsonSchema } from "../api/schema/hson-schema.js";
import type { ActionArgsInput, ActionArgsOptions } from "../internal/action-args.js";
import type { Locus, LocusActionContext, LocusActionOrigin, LocusActionTerminalOutcome, LocusActivity,
  LocusActivityKind, LocusConnectionContext, LocusIncarnationId, LocusLogicalMapId } from "./locus.types.js";
import type { BrowserHtmlProducer } from "../internal/browser-html-producer.js";
import type { DeliveryDocument } from "../internal/delivery-document.js";

export type LiveHostRequestResult = Response | DeliveryDocument;
type DocumentOrResponseHandler = (request: Request, context: LiveHostApplicationContext) =>
  LiveHostRequestResult | Promise<LiveHostRequestResult>;
type RequestHandler = DocumentOrResponseHandler | BrowserHtmlProducer | DeliveryDocument;
type RequestTuple = readonly [path: string, handle: RequestHandler];

export type LiveHostHttpMethod = {
  (path: string, handle: RequestHandler): LiveHostRequestRoute;
  (route: RequestTuple, ...routes: readonly RequestTuple[]): readonly LiveHostRequestRoute[];
};

type ManagedLocus = Readonly<{
  activity: LocusActivity;
  dispose(): void;
}>;

export type LiveHostPrincipal = Readonly<{
  id?: string;
  anonymous: boolean;
  value?: unknown;
}>;

export type LiveHostApplicationContext = Readonly<{
  applicationName: string;
  correlationId: string;
  principal: LiveHostPrincipal;
  clientAddress?: string;
}>;

export type LiveHostRequestRoute = Readonly<{
  method: string;
  path: string;
  handle(
    request: Request,
    context: LiveHostApplicationContext,
  ): Response | Promise<Response>;
}>;

export type LiveHostConnection = Readonly<{
  send(data: string | Uint8Array): void;
  close(code?: number, reason?: string): void;
  onMessage(listener: (data: string | Uint8Array) => void): () => void;
  onClose(listener: () => void): () => void;
}>;

export type LiveHostConnectionRoute = Readonly<{
  path: string;
  accept(
    request: Request,
    connection: LiveHostConnection,
    context: LiveHostApplicationContext,
  ): void | Promise<void>;
}>;

export type LiveHostApplication = Readonly<{
  name: string;
  requests?: readonly LiveHostRequestRoute[];
  connections?: readonly LiveHostConnectionRoute[];
  ready?(): boolean;
  dispose(): void | Promise<void>;
}>;

export type LiveHostActionContext = Readonly<{ applicationName: string }>;

export type LiveHostActionAuthorizationContext = Readonly<{
  action: string;
  session: Omit<Extract<LocusActionOrigin, { kind: "session" }>, "kind">;
  logicalMapId: LocusLogicalMapId;
  incarnationId: LocusIncarnationId;
  connection?: LocusConnectionContext;
}>;

type DataSchema = HsonSchema<unknown, "data">;
type ActionTarget = "host" | "local";
type LocusActionOutput = HsonDataInput | void | Promise<HsonDataInput | void>;
type LocalActionContext = Readonly<{ signal: AbortSignal }>;
type LocalEventHandler = (context: LocalActionContext, args: HsonDataValue | undefined) => void | Promise<void>;
type LocalQueryResult = string | Iterable<string> | AsyncIterable<string>;
type TypedQueryResult = HsonDataInput | Iterable<HsonDataInput> | AsyncIterable<HsonDataInput>;
type LocalQueryHandler = (...inputs: string[]) => LocalQueryResult | Promise<LocalQueryResult>;
type ExactActionArgs<Schema extends DataSchema | undefined, Required extends boolean> =
  HsonDataValue<Schema extends DataSchema ? Schema : DataSchema> | (Required extends true ? never : undefined);
type ActionArgumentContract<Schema extends DataSchema | undefined, Required extends boolean> =
  Readonly<(Required extends true ? { required: true } : { required?: Required })
    & (Schema extends DataSchema ? { schema: Schema } : { schema?: never })>;

/** Named configuration type for an Action whose inputs are certified by its Schema. */
export type LiveHostActionDefinition<
  Schema extends DataSchema | undefined = undefined,
  Target extends ActionTarget = "host",
  Required extends boolean = false,
  Output = unknown,
> = Target extends "local" ? LocalCatalogAction : ApplicationAction<ExactActionArgs<Schema, Required>, Output>
  & NamedActionArgs<Schema, Required>;

/** A host Action executed inside a bound Locus authority turn. */
export type LiveHostGovernedActionDefinition<Schema extends DataSchema | undefined = undefined, Required extends boolean = false> =
  GovernedAction<ExactActionArgs<Schema, Required>> & NamedActionArgs<Schema, Required>;

type NamedActionArgs<Schema extends DataSchema | undefined, Required extends boolean> = [Schema, Required] extends [undefined, false]
  ? Readonly<{ args?: ActionArgumentContract<Schema, Required> }>
  : Readonly<{ args: ActionArgumentContract<Schema, Required> }>;

type LocalCatalogAction = Readonly<{
  target: "local";
  authority?: never;
  authorize?: never;
  args?: never;
}> & (Readonly<{ signature?: never; handler: LocalEventHandler | LocalQueryHandler }>
  | Readonly<{
    /** Checked Data contract for a statically imported executable handler. */
    signature: ExecutableSignature;
    handler: (...inputs: never[]) => TypedQueryResult | Promise<TypedQueryResult>;
  }>);

type ApplicationAction<Payload, Output = unknown> = Readonly<{
  target: "host";
  signature?: ExecutableSignature;
  authority?: never;
  handler: (context: LiveHostActionContext, args: Payload) => Output;
  authorize?: never;
}>;

type GovernedAction<Payload> = Readonly<{
  target: "host";
  signature?: ExecutableSignature;
  authority: "locus";
  handler: (context: LocusActionContext, args: Payload) => LocusActionOutput;
  authorize?: (context: LiveHostActionAuthorizationContext, args: Payload) => boolean | Promise<boolean>;
}>;

export type CatalogAction<Payload = never> = LocalCatalogAction | (ActionArgsOptions & (ApplicationAction<Payload> | GovernedAction<Payload>));

export type LiveHostActionCatalog = Readonly<Record<string, CatalogAction>>;

type ActionNames<A extends LiveHostActionCatalog, Contract> = {
  [Name in keyof A]: Extract<A[Name], Contract> extends never ? never : Name;
}[keyof A] & string;

type InvocationArgs<Action> = Action extends { args: { required: true } }
  ? [args: ActionArgsInput] : [args?: ActionArgsInput];

export type LiveHost<A extends LiveHostActionCatalog = LiveHostActionCatalog> = LiveHostApplication & Readonly<{
  requests: readonly LiveHostRequestRoute[];
  bind(locus: Locus): void;
  actions: Readonly<{
    invoke<Name extends ActionNames<A, { target: "host"; authority?: never }>>(name: Name,
      ...args: InvocationArgs<A[Name]>): Promise<Awaited<ReturnType<A[Name]["handler"]>>>;
    invokeOn<Name extends ActionNames<A, { target: "host"; authority: "locus" }>>(locus: Locus, name: Name,
      ...args: InvocationArgs<A[Name]>): Promise<LocusActionTerminalOutcome>;
  }>;
  dispose(): Promise<void>;
  add(...routes: readonly LiveHostRequestRoute[]): void;
  GET: LiveHostHttpMethod;
  POST: LiveHostHttpMethod;
  PUT: LiveHostHttpMethod;
  DELETE: LiveHostHttpMethod;
}>;

export type LiveHostRuntime = Readonly<{
  applicationNames: readonly string[];
  ready(): boolean;
  dispose(): Promise<void>;
}>;

export type LiveHostLocusRegistryResult<T> =
  | Readonly<{ ok: true; value: T }>
  | Readonly<{
      ok: false;
      error: Readonly<{
        code: string;
        message: string;
        cause?: unknown;
      }>;
    }>;

export type LiveHostLocusAcquisition<TLocus extends ManagedLocus = Locus> = Readonly<{
  locus: TLocus;
  release(): void;
}>;

export type LiveHostLocusEvictionResult =
  | Readonly<{ status: "evicted" }>
  | Readonly<{ status: "not-found" }>
  | Readonly<{
      status: "busy";
      blockers: readonly (LocusActivityKind | "acquisition" | "loading" | "disposing")[];
    }>
  | Readonly<{ status: "disposing" }>
  | Readonly<{
      status: "failed";
      error: Readonly<{
        code: string;
        message: string;
        cause?: unknown;
      }>;
    }>;

export type LiveHostLocusRegistryOptions<TLocus extends ManagedLocus = Locus> = Readonly<{
  maxLoci: number;
  idleMs: number;
  automaticSweep?: boolean;
  sweepIntervalMs?: number;
  create(key: string): TLocus | Promise<TLocus>;
  dispose?(locus: TLocus): void | Promise<void>;
}>;

export type LiveHostLocusRegistry<TLocus extends ManagedLocus = Locus> = Readonly<{
  acquire(key: string): Promise<LiveHostLocusRegistryResult<LiveHostLocusAcquisition<TLocus>>>;
  has(key: string): boolean;
  evict(key: string): Promise<LiveHostLocusEvictionResult>;
  dispose(): Promise<void>;
}>;
