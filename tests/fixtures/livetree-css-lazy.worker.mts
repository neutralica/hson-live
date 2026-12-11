import { parentPort } from "node:worker_threads";
import { lazy_css_cases } from "./livetree-css-lazy-cases.mts";
let cases = 0;
lazy_css_cases((_name, run) => { run(); cases++; });
parentPort?.postMessage({ cases });
