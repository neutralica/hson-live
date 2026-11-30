const CASE_STATUSES = new Set(["pass", "fail", "skip", "unsupported", "cancelled", "error"]);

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

/** Bridge a legacy suite’s named cases and required terminal into its owning Node test file. */
export function create_test_event_emitter(suiteId, plannedCases, owner) {
  require_string(suiteId, "suiteId");
  const plan = plannedCases && new Set(plannedCases);
  if (plan && plan.size !== plannedCases.length) throw new Error("Duplicate planned test case ID.");
  const completeNative = process[Symbol.for("hson.native-legacy-cases")]?.(owner, suiteId);
  const nativeCases = new Map();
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
    nativeCases.set(caseId, { title });
  }

  function diagnostic(caseId, kind, message) {
    require_string(caseId, "caseId");
    require_string(kind, "kind");
    require_string(message, "message");
    if (!activeCaseIds.has(caseId)) throw new Error(`Diagnostic has no active case: ${caseId}`);
    nativeCases.get(caseId).diagnostic = message;
  }

  function case_end(caseId, status) {
    require_string(caseId, "caseId");
    if (!CASE_STATUSES.has(status)) throw new Error(`Invalid test case status: ${status}`);
    if (!activeCaseIds.delete(caseId)) throw new Error(`Test case is not active: ${caseId}`);
    completedStatuses.push(status);
    const result = nativeCases.get(caseId);
    result.status = status;
    if (!completeNative) console.log(status + " - " + result.title + (result.diagnostic ? " (" + result.diagnostic + ")" : ""));
  }

  function terminal(status) {
    if (!CASE_STATUSES.has(status)) throw new Error(`Invalid test terminal status: ${status}`);
    if (terminalEmitted) throw new Error("Test event terminal may only be emitted once.");
    if (activeCaseIds.size > 0) throw new Error("Test event terminal requires every case to end.");
    const derived = derive_terminal_status(completedStatuses);
    if (status !== derived) throw new Error(`Test event terminal ${status} contradicts completed cases (${derived}).`);
    if (status === "pass" && plan && seenCaseIds.size !== plan.size) throw new Error("Successful suite did not reach every planned case.");
    terminalEmitted = true;
    if (!completeNative) console.log(suiteId + " " + status);
    completeNative?.(nativeCases.values());
    if (["fail", "error", "cancelled"].includes(status)) process.exitCode = 1;
  }

  return Object.freeze({ case_begin, diagnostic, case_end, terminal });
}
