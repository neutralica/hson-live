# ECO02 replay

Copy the drivers to a disposable directory. Place clean, locked installs and built distributions in its `baseline` and `candidate` children, at the pins in the report. Clone the private baseline checkout to `baseline-counted` and apply the counter patch there. The counted arm supplies counters only.

Run `sh prepare-deck.sh <Deck checkout>` to produce matched application copies with independent package resolution. The input Deck source is the current local linked application at measurement time. Its compiled Part digests are recorded in the measurements. The wide variant explicitly adds passive siblings and activates the existing temperature Part. Fixture source is copied from the owner’s Deck separately from all HSON source.

Copy each disposable baseline fixture to the matching position under `fixtures/baseline-counted`, pointing its `node_modules/hson-live` symlink at the instrumented package. Run `sh with-window.sh sh run-matched.sh` and `sh with-window.sh sh run-counts.sh` serially on a quiet machine with the same Node and Chrome versions. Both scripts produce positive records per arm, mode, and witness. Keep the normal and counted output streams separate. Concatenate them for `python3 summarize.py <combined log> measurements.json`, then use `python3 tables.py measurements.json <count log>` for the tables.

The compressed sample file prefixes each JSON row with the record family. It contains matched browser and authority rows as well as the counted baseline rows. The timings, allocation estimates, GC, wire sizes, graph effects and native effects can be recomputed from these records.
