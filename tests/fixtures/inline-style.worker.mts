import { parentPort } from "node:worker_threads";
import { inline_style_cases } from "./inline-style-cases.mts";
import { install_fake_document } from "../helpers/fake-document.mts";

if (globalThis.document === undefined) install_fake_document();

let cases = 0;
inline_style_cases((_name, run) => { run();cases++; });
parentPort?.postMessage({ cases });
