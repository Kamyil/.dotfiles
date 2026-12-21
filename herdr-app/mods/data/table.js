// The data viewer's logic, with no UI: what kind a file is, CSV/TSV parsing,
// filtering, sorting and JSON formatting. Kept apart from main.js so it can be
// tested outside Herdr.

// What to show a file as: "table" (with its separator) or "json"; null for
// anything else.
export function kindOf(file, text) {
  const ext = (file.match(/\.([^./]+)$/)?.[1] ?? "").toLowerCase();
  if (["json", "jsonc", "geojson", "har", "ipynb"].includes(ext)) return { kind: "json" };
  if (["jsonl", "ndjson"].includes(ext)) return { kind: "json", lines: true };
  if (["tsv", "tab"].includes(ext)) return { kind: "table", sep: "\t" };
  if (ext === "csv" || ext === "txt") return { kind: "table", sep: sniff(text) };
  const start = text.trimStart()[0];
  return start === "{" || start === "[" ? { kind: "json" } : null;
}

// European spreadsheets write CSV with ";" (the comma is their decimal mark);
// count both, and tabs, on the first line outside quotes.
export function sniff(text) {
  const counts = { ",": 0, ";": 0, "\t": 0, "|": 0 };
  let quoted = false;
  for (const ch of text.slice(0, 20000)) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "\n") break;
    else if (!quoted && ch in counts) counts[ch] += 1;
  }
  const [best, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return count > 0 ? best : ",";
}

// RFC 4180: quoted fields may hold the separator, newlines and "" for a quote.
export function parse(text, sep) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; // a byte order mark
  const n = text.length;
  for (; i < n; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === sep) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  // Blank lines are not records.
  return rows.filter((r) => r.length > 1 || r[0] !== "");
}

// "1 234,5", "1,234.5", "-3e2", "12%": a number for sorting, or null.
export function numeric(value) {
  let s = value.trim().replace(/[\s\u00a0%]/g, "");
  if (!s) return null;
  if (/^-?[\d.]+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,(?=\d{3}(\D|$))/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Columns where most sampled values are numbers: they sort numerically and
// sit right-aligned.
export function numericColumns(rows, columns, sample = 500) {
  const out = [];
  for (let c = 0; c < columns; c++) {
    let numbers = 0;
    let filled = 0;
    for (const row of rows.slice(0, sample)) {
      const v = row[c] ?? "";
      if (!v.trim()) continue;
      filled += 1;
      if (numeric(v) !== null) numbers += 1;
    }
    out.push(filled > 0 && numbers / filled >= 0.8);
  }
  return out;
}

// Each column's width in characters, from its header (with room for a sort
// arrow) and a sample of rows.
export function widths(header, rows, { min = 3, max = 40, sample = 500 } = {}) {
  return header.map((name, c) => {
    let w = name.length + 2;
    for (const row of rows.slice(0, sample)) w = Math.max(w, (row[c] ?? "").length);
    return Math.min(max, Math.max(min, w));
  });
}

// The filter: words that must all match, case ignored. A word "col:text"
// matches only in the columns whose header starts with "col".
export function matcher(query, header) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const names = header.map((h) => h.toLowerCase());
  const tests = words.map((word) => {
    const at = word.indexOf(":");
    if (at > 0) {
      const name = word.slice(0, at);
      const value = word.slice(at + 1);
      const cols = names.flatMap((h, c) => (h.startsWith(name) ? [c] : []));
      if (cols.length) return (row) => cols.some((c) => (row[c] ?? "").toLowerCase().includes(value));
    }
    return (row, joined) => joined.includes(word);
  });
  return (row, joined) => tests.every((test) => test(row, joined));
}

// The row indexes to show, filtered then sorted. `joined` holds each row's
// cells lowercased and joined, computed once per file.
export function view(rows, joined, header, { query = "", sort = null, numbers = [] } = {}) {
  const match = matcher(query, header);
  const out = [];
  for (let i = 0; i < rows.length; i++) if (!match || match(rows[i], joined[i])) out.push(i);
  if (sort) {
    const { col, dir } = sort;
    const key = numbers[col]
      ? (i) => numeric(rows[i][col] ?? "")
      : (i) => (rows[i][col] ?? "").toLowerCase();
    const keys = new Map(out.map((i) => [i, key(i)]));
    out.sort((a, b) => {
      const x = keys.get(a);
      const y = keys.get(b);
      // Blanks and non-numbers go last either way.
      if (x === null || x === "") return y === null || y === "" ? a - b : 1;
      if (y === null || y === "") return -1;
      return (x < y ? -1 : x > y ? 1 : a - b) * (dir === "desc" ? -1 : 1);
    });
  }
  return out;
}

// JSON indented two spaces. JSON Lines become one array. Text that isn't JSON
// comes back as it is, with the parser's complaint.
export function formatJson(text, lines = false) {
  try {
    const value = lines
      ? text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l))
      : JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    return { text: JSON.stringify(value, null, 2), error: null };
  } catch (err) {
    return { text, error: err?.message ?? String(err) };
  }
}

// One column of the shown rows, summed up. A number column gives min,
// median, mean, max and a histogram; any other its most common values.
// Cells that are blank (or, in a number column, not numbers) are counted
// apart, never binned.
export function summarize(rows, shown, col, isNumber, { bins = 20, top = 10 } = {}) {
  let blanks = 0;
  if (isNumber) {
    const values = [];
    let other = 0;
    for (const i of shown) {
      const raw = rows[i][col] ?? "";
      if (!raw.trim()) { blanks += 1; continue; }
      const n = numeric(raw);
      if (n === null) other += 1;
      else values.push(n);
    }
    if (!values.length) return { kind: "number", count: 0, blanks, other, bins: [] };
    values.sort((a, b) => a - b);
    const min = values[0];
    const max = values[values.length - 1];
    const mid = values.length >> 1;
    const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    // Whole numbers over a small range get one bar per value, not fractions of one.
    const whole = values.every(Number.isInteger);
    const count = max === min ? 1 : whole && max - min + 1 <= bins ? max - min + 1 : bins;
    const width = max === min ? 1 : whole && count === max - min + 1 ? 1 : (max - min) / count;
    const out = Array.from({ length: count }, (_, b) => ({ lo: min + b * width, hi: min + (b + 1) * width, n: 0 }));
    for (const v of values) out[Math.min(count - 1, Math.floor((v - min) / width))].n += 1;
    if (whole && width === 1) for (const bin of out) bin.hi = bin.lo;
    return { kind: "number", count: values.length, blanks, other, min, max, median, mean, bins: out };
  }
  const counts = new Map();
  for (const i of shown) {
    const raw = (rows[i][col] ?? "").trim();
    if (!raw) { blanks += 1; continue; }
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const rest = sorted.slice(top).reduce((sum, [, n]) => sum + n, 0);
  return {
    kind: "text",
    count: shown.length - blanks,
    blanks,
    distinct: counts.size,
    top: sorted.slice(0, top).map(([value, n]) => ({ value, n })),
    rest,
  };
}

// 1234567 as "1 234 567", 3.14159 as "3.14", 0.000123 as "0.000123".
export function formatNumber(n) {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  let text;
  if (Number.isInteger(n)) text = String(n);
  else if (abs >= 100) text = n.toFixed(1);
  else if (abs >= 1) text = n.toFixed(2);
  else text = String(Number(n.toPrecision(3)));
  const [int, frac] = text.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  return frac ? `${grouped}.${frac.replace(/0+$/, "") || "0"}`.replace(/\.0$/, "") : grouped;
}
