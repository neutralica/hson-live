export const HSON_TEST_EVENT_PREFIX = "<HSON_TEST_EVENT>";

const CASE_STATUSES = new Set(["pass", "fail", "skip", "unsupported", "cancelled", "error"]);
let emitterSequence = 0;

function emit(record) {
  process.stdout.write(`${HSON_TEST_EVENT_PREFIX}${JSON.stringify(record)}\n`);
}

function require_string(value, label) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Test event ${label} must be a non-empty string.`);
  }
}

function derive_terminal_status(statuses) {
  if (statuses.includes("error")) return "error";
  if (statuses.includes("fail")) return "fail";
  if (statuses.includes("cancelled")) return "cancelled";
  if (statuses.includes("pass")) return "pass";
  if (statuses.length > 0 && statuses.every((status) => status === "skip")) return "skip";
  if (statuses.includes("unsupported")) return "unsupported";
  throw new Error("Test event terminal status cannot be derived from completed cases.");
}

/** Creates the child-side event writer for one executable suite. */
export function create_test_event_emitter(suiteId, plannedCases, owner) {
  require_string(suiteId, "suiteId");
  // Reuse the runner's synchronous observation transport, including when a
  // nested process captures stdout or a Worker has a separate output stream.
  const observer = process.env.HSON_VALIDATION_EVENTS ? process[Symbol.for("hson.validation.observe")] : undefined;
  const id = ++emitterSequence;
  const observe = (type, fields = {}) => observer?.({ type, id, suiteId, ...fields });
  const plan = plannedCases && new Set(plannedCases);
  if (plan && plan.size !== plannedCases.length) throw new Error("Duplicate planned test case ID.");
  const completeNative = process[Symbol.for("hson.native-legacy-cases")]?.(owner, suiteId);
  const nativeCases = new Map();
  observe("suite-start", { plannedCases });
  const seenCaseIds = new Set();
  const activeCaseIds = new Set();
  const completedStatuses = [];
  let terminalEmitted = false;

  function case_begin(caseId, title) {
    require_string(caseId, "caseId");
    require_string(title, "title");
    if (terminalEmitted) throw new Error("Test event case_begin cannot follow terminal.");
    if (seenCaseIds.has(caseId)) throw new Error(`Duplicate test case ID: ${caseId}`);
    if (plan && !plan.has(caseId)) throw new Error(`Unplanned test case ID: ${caseId}`);
    seenCaseIds.add(caseId);
    activeCaseIds.add(caseId);
    if (completeNative) nativeCases.set(caseId, { title });
    emit({ t: "case_begin", caseId, title });
    observe("case-start", { caseId });
  }

  function diagnostic(caseId, kind, message) {
    require_string(caseId, "caseId");
    require_string(kind, "kind");
    require_string(message, "message");
    if (!activeCaseIds.has(caseId)) throw new Error(`Diagnostic has no active case: ${caseId}`);
    if (completeNative) nativeCases.get(caseId).diagnostic = message;
    emit({ t: "diagnostic", caseId, kind, message });
  }

  function case_end(caseId, status) {
    require_string(caseId, "caseId");
    if (!CASE_STATUSES.has(status)) throw new Error(`Invalid test case status: ${status}`);
    if (!activeCaseIds.delete(caseId)) throw new Error(`Test case is not active: ${caseId}`);
    completedStatuses.push(status);
    if (completeNative) nativeCases.get(caseId).status = status;
    emit({ t: "case_end", caseId, status });
    observe("case-end", { caseId, status });
  }

  function terminal(status) {
    if (!CASE_STATUSES.has(status)) throw new Error(`Invalid test terminal status: ${status}`);
    if (terminalEmitted) throw new Error("Test event terminal may only be emitted once.");
    if (activeCaseIds.size > 0) throw new Error("Test event terminal requires every case to end.");
    const derived = derive_terminal_status(completedStatuses);
    if (status !== derived) throw new Error(`Test event terminal ${status} contradicts completed cases (${derived}).`);
    if (status === "pass" && plan && seenCaseIds.size !== plan.size) throw new Error("Successful suite did not reach every planned case.");
    terminalEmitted = true;
    emit({ t: "terminal", suiteId, status });
    observe("suite-end", { status });
    completeNative?.(nativeCases.values());
    if (["fail", "error", "cancelled"].includes(status)) process.exitCode = 1;
  }

  return Object.freeze({ case_begin, diagnostic, case_end, terminal });
}
