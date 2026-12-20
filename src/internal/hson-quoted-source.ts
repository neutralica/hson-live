type Range = Readonly<{ start: number; end: number }>;

/** Decode an already bounded quote interior. Embedded ranges have their own
 * lexical context, so only their physical line endings belong to this layer. */
export function decode_hson_quoted_source(raw: string, embedded: readonly Range[] = []) {
  const boundaries = [0];
  const escapes: Range[] = [];
  const literalSigils = new Set<number>();
  let value = "";
  let complete = true;
  let operand = 0;
  for (let start = 0; start < raw.length;) {
    while (embedded[operand] !== undefined && embedded[operand]!.end <= start) operand++;
    const outer = embedded[operand] === undefined || start < embedded[operand]!.start;
    let end = start + 1;
    const ch = raw[start];
    if (ch === "\\" && outer) {
      if (raw[end] === "u") {
        end++;
        while (end < start + 6 && /^[0-9A-Fa-f]$/.test(raw[end] ?? "")) end++;
      } else end = Math.min(raw.length, end + 1);
      escapes.push({ start, end });
      if (complete) {
        try {
          const decoded: string = JSON.parse('"' + raw.slice(start, end) + '"');
          if (/[%^#?]/.test(decoded)) literalSigils.add(value.length);
          value += decoded;
        } catch { complete = false; }
      }
    } else if (complete) {
      if (ch === "\r" && raw[end] === "\n") end++;
      value += ch === "\r" ? "\n" : ch;
    }
    if (complete) boundaries.push(end);
    start = end;
  }
  return { boundaries, value, escapes, literalSigils, complete };
}
