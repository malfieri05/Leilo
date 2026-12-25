/** Reads a CSV file (quotes, commas and line breaks inside quotes) into rows keyed by header. */
export function parseCsv(text: string, skipLines = 0): Record<string, string>[] {
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (let i = 0; i < skipLines; i += 1) at = text.indexOf("\n", at) + 1;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (; at < text.length; at += 1) {
    const char = text[at];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[at + 1] === '"') {
        cell += '"';
        at += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  if (cell || row.length) rows.push([...row, cell]);
  const header = (rows.shift() ?? []).map((name) => name.trim());
  return rows.filter((cells) => cells.length > 1).map((cells) => Object.fromEntries(header.map((name, i) => [name, (cells[i] ?? "").trim()])));
}
