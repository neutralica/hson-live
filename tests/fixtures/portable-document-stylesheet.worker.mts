import { parentPort, workerData } from "node:worker_threads";
import { decode_portable_document_stylesheet, render_portable_document_stylesheet } from "../../src/internal/css/portable-document-stylesheet.ts";

const record = decode_portable_document_stylesheet(workerData);
parentPort?.postMessage({ record, css: render_portable_document_stylesheet(record) });
