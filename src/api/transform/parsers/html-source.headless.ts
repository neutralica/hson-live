import { decode_html_headless } from "./decode-html-headless.js";
import type { HtmlReader } from "./html-markup.js";

export const html_reader: HtmlReader = { decode: decode_html_headless };
