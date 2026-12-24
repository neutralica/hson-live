# Replaying ECO04

Put the exact baseline and candidate in isolated, locked worktrees under a disposable parent as `baseline` and `candidate`. Build each using `npm run build`. Keep test allocations, caches, browser profiles and builds private.

Export `prepare-deck.sh`, `measure-browser.mjs` and `with-window.sh` from `records/ECO02:project-records/ECO02/replay/` into the disposable parent. Apply `measure-browser.patch` to the copied driver. Run `sh prepare-deck.sh <Deck checkout>` once. It copies one Deck input for both arms and adds 0, 192, 500 and 1,000 passive paragraphs to the temperature variant. The evidence includes the compiled Part digests. The unmodified Deck supplies the structured CSS and SVG controls.

Copy the other ECO04 replay files into the parent. Run `sh with-window.sh sh run-matched.sh > matched.log 2>&1` and `sh with-window.sh sh run-visitor.sh > visitor.log 2>&1` serially without competing measurement jobs. `node summarize.mjs` compares actual effects and Part digests and writes the combined samples. The positive visits and observer results are necessary for interpreting the timing.

Copy `tests/closed-native-reuse.dist.test.mjs` into the disposable baseline and run it with `HSON_ECO04_REFERENCE=1 node --test tests/closed-native-reuse.dist.test.mjs`. Run it on the candidate without the environment override. It exercises the same eight cases through the full and selective paths. Run `node configured-wire.mjs baseline` and `node configured-wire.mjs candidate` from the parent to compare the actual configured 2,048-byte closed live-record boundary. Both runs require a disposable Chrome profile and a local application host.

The report and qualification terminals identify the independent runtime controls and exact receipt. The archive sizes are samples of the exact build and its linked applications. The procedure stops at local archive verification.
