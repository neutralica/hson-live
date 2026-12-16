import { browserExecutableGraph } from "./browser-executable-graph.js";

/** Use the existing scheduler with Query destinations and no writable Data root. */
export function browserQueryResults(plan, handlers, owner) {
  const answers = new Map();
  const indexes = new Map();
  const inputCount = plan.inputs.length;
  const sites = plan.sites.map((site, index) => {
    const lowered = {...site,
      signature: {parameters: site.operands.map((_, index) => ({name: `arg${index}`, type: "str"})), result: "str", successive: true},
      operands: site.operands.map(operand => typeof operand === "string" ? JSON.stringify(operand)
        : [operand[1] === "answer" ? inputCount + operand[0] : operand[0], []]),
    };
    indexes.set(lowered, index);
    return lowered;
  });
  let graph, inputs;
  const producers = ([slot]) => slot < inputCount ? [] : [sites[slot - inputCount]];
  const linked = Object.fromEntries(plan.sites.map(({name}) => [name, async function* (...args) {
    const result = await handlers[name](...args);
    if (typeof result === "string") yield result;
    else yield* result;
  }]));

  return {
    display(current) {
      if (current?.length !== inputCount) throw new Error("Missing granted hosted Query inputs.");
      inputs = current;
      const available = [];
      for (const [index, site] of sites.entries()) {
        available[index] = site.operands.every(operand => typeof operand === "string"
          || (operand[0] < inputCount ? inputs[operand[0]] !== null : available[operand[0] - inputCount]));
        if (!available[index]) answers.delete(index);
      }
    },
    schedule() {
      if (inputs === undefined) return;
      graph ??= browserExecutableGraph({sites}, linked, {
        ready: owner.ready, report: owner.report, producers,
        select(operand) {
          const [slot] = operand;
          return {producers: producers(operand), value: slot < inputCount ? inputs?.[slot] ?? undefined : answers.get(slot - inputCount)};
        },
        publish(site, value, check, installed) {
          const index = indexes.get(site);
          if (answers.get(index) === value) { check(); installed(); return; }
          owner.publish({index, value}, check, () => { answers.set(index, value); installed(); });
        },
        fail() { /* The owner retains the last accepted answer. */ },
      });
      graph.refresh();
    },
    text(pending) { return plan.outputs.map(({path, source}) => ({path, value: pending?.index === source ? pending.value : answers.get(source)})); },
    clear() {
      graph?.dispose(false);
      graph = inputs = undefined;
      answers.clear();
    },
  };
}
