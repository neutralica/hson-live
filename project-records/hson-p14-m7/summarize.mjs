import { readFile, writeFile } from "node:fs/promises";
const [source, target] = process.argv.slice(2);
const raw = JSON.parse(await readFile(source, "utf8"));
const median = list => {
  const sorted = list.slice().sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const rows = [];
for (const kind of new Set(raw.map(sample => sample.kind))) {
  for (const mode of new Set(raw.map(sample => sample.mode))) {
    const samples = raw.filter(sample => sample.kind === kind && sample.mode === mode);
    if (!samples.length) continue;
    const middle = read => median(samples.map(read).filter(Number.isFinite));
    const traffic = phase => middle(sample => sample[phase].host.net
      .reduce((total, transfer) => total + transfer.bytes, 0));
    rows.push({
      kind, mode, runs: samples.length,
      ssrMs: middle(s => s.initial.ssr),
      readyMs: middle(s => s.initial.ready),
      actionVisibleMs: middle(s => s.update.trustedToVisibleMs),
      recoveryMs: middle(s => s.recovery.ms),
      initialBodyBytes: traffic("initial"),
      actionSyncBytes: middle(s => s.update.host.net.filter(x => x.kind === "sync" && x.dir === "response")
        .reduce((total, transfer) => total + transfer.bytes, 0)),
      recoveryBodyBytes: traffic("recovery"),
      issuerActionCpuMs: middle(s => s.update.host.hostCpuMs),
      publisherActionCpuMs: middle(s => s.update.host.publication.find(step => step.name === "direct authorized transition")?.cpuMs),
      browserInitialTaskMs: middle(s => s.initial.cpu.taskMs),
      browserActionTaskMs: middle(s => s.update.cpu.taskMs),
      browserRecoveryTaskMs: middle(s => s.recovery.cpu.taskMs),
      sampledHeapHighWaterBytes: middle(s => s.memory.sampledHighWater),
      heapAfterDisposalBytes: middle(s => s.memory.disposedAfterGC.used),
    });
  }
}
await writeFile(target, JSON.stringify(rows, null, 2) + "\n");
