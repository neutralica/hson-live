      const bench = async ({first, second, kind, n}) => {
        const input = document.getElementById("editor");
        const peers = [...document.querySelectorAll("#rows article, #rows h3, #rows .visitor-style-probe")];
        const characters = peers.map(node => node.firstChild);
        const fire = index => {
          const probe = kind === "equal" || index % 2 === 1 ? ".25" : ".75";
          input.value = JSON.stringify([{...first, probe}, second]);
          input.dispatchEvent(new InputEvent("input"));
        };
        const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
        for (let index = 0; index < 12; index++) { fire(index); await flush(); }
        const begin = __p14.metrics;
        const errors = __p14.errors.length;
        const mutations = [];
        const observer = new MutationObserver(records => mutations.push(...records));
        observer.observe(document.body, {attributes: true, childList: true, characterData: true, subtree: true});
        const samples = [], settledSamples = [];
        for (let index = 0; index < n; index++) {
          const start = performance.now();
          fire(index);
          samples.push(performance.now() - start);
          await flush();
          settledSamples.push(performance.now() - start);
        }
        mutations.push(...observer.takeRecords());
        observer.disconnect();
        const current = [...document.querySelectorAll("#rows article, #rows h3, #rows .visitor-style-probe")];
        if (current.length !== peers.length || !current.every((node, i) => node === peers[i] && node.firstChild === characters[i])) {
          throw new Error("Visitor measurement lost native identity");
        }
        if (__p14.errors.length !== errors || getComputedStyle(visitorProbes[0]).opacity !== "0.25") throw new Error("Visitor measurement output");
        const counters = Object.fromEntries(Object.entries(__p14.metrics).map(([key, value]) => [key, value - (begin[key] ?? 0)]));
        const native = mutations.reduce((counts, record) => ({...counts, [record.type]: (counts[record.type] ?? 0) + 1}), {});
        return {kind, n, samples, settledSamples, native, counters, output: visitorProbes.map(node => node.getAttribute("style"))};
      };
      const command = browser.command, events = browser.events;
      const nativeRows = [];
      const sum = node => node.selfSize + node.children.reduce((total, child) => total + sum(child), 0);
      for (const kind of ["changing", "equal"]) {
        const batch = () => browser.evaluate(`(${bench})(${JSON.stringify({first, second, kind, n: 48})})`);
        const row = await batch();
        await command("HeapProfiler.collectGarbage");
        const before = await command("Runtime.getHeapUsage");
        await command("HeapProfiler.startSampling", {samplingInterval: 16384,
          includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true});
        await batch();
        row.allocation = sum((await command("HeapProfiler.stopSampling")).profile.head);
        await command("HeapProfiler.collectGarbage");
        const after = await command("Runtime.getHeapUsage");
        row.heap = [before.usedSize, after.usedSize];
        const trace = [], complete = [];
        events.set("Tracing.dataCollected", trace);
        events.set("Tracing.tracingComplete", complete);
        await command("Tracing.start", {categories: "devtools.timeline,v8", transferMode: "ReportEvents"});
        await batch();
        await command("Tracing.end");
        for (let i = 0; !complete.length && i < 160; i++) await new Promise(resolve => setTimeout(resolve, 25));
        assert(complete.length, "visitor GC trace completed");
        events.delete("Tracing.dataCollected");
        events.delete("Tracing.tracingComplete");
        const gc = trace.flatMap(({value}) => value).filter(e => e.ph === "X" && ["MinorGC", "MajorGC"].includes(e.name));
        row.gc = {minor: gc.filter(e => e.name === "MinorGC").length, major: gc.filter(e => e.name === "MajorGC").length,
          ms: gc.reduce((total, e) => total + e.dur / 1000, 0)};
        nativeRows.push(row);
      }
      const {gzipSync, brotliCompressSync} = await import("node:zlib");
      console.log("ECO04_VISITOR " + JSON.stringify({arm: process.env.ECO04_ARM, witness: "visitor",
        linked: [asset.length, gzipSync(asset, {level: 9}).length, brotliCompressSync(asset).length], results: nativeRows}));
