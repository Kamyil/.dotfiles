// Data files in a Herdr pane beside your terminals: CSV and TSV as a table you
// can filter and sort, JSON (and JSON Lines) indented with syntax colors and
// folding. Open it with
//   herdr-app do pane.split '{"direction":"right","mod":"data","props":{"file":"/abs/file.csv"}}'
// (shell: dv FILE; nvim: <leader>mp on a CSV/TSV/JSON buffer). It re-reads the
// file whenever it is saved.
//
// Table keys once the pane has the keyboard (click it, or Ctrl+h/l onto it):
//   j/k ↓/↑ a row · d/u Ctrl+d/u half a page · gg/G first/last row
//   h/l ←/→ slide the columns · / filter (Enter or Esc back to the table)
//   s sort by the first shown column (again: descending, again: off; or click
//   a header) · Enter the row's fields in full · y copy the row as TSV
//   c a chart of the first shown column, for the rows the filter keeps: a
//   histogram with min/median/mean/max for numbers, the top values otherwise
// The filter takes words that must all match; "col:text" looks in the columns
// whose header starts with "col".
import { View, div } from "gpui-kit";
import { v_flex, h_flex, v_virtual_list, Scrollbar, VirtualListScrollHandle, Input, InputState, Editor, EditorState } from "gpui-base";
import { nextCommand, props, readTextFile, settings, theme, watchFolder } from "herdr";
import { kindOf, parse, numericColumns, widths, view, formatJson, summarize, formatNumber } from "./table.js";

const ROW_H = 24;
const FONT = 12.5;
const CHAR_W = 7.6; // a mono cell's width at FONT, px
const CELL_PAD = 14; // px between columns
const GG_MS = 600;
const JSON_MAX = 4_000_000; // characters the code view is given before truncating

const dirName = (path) => path.slice(0, path.lastIndexOf("/")) || "/";
const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);
const clip = (text, chars) => (text.length > chars ? text.slice(0, Math.max(1, chars - 1)) + "…" : text);
const oneLine = (text) => text.replace(/\r?\n/g, " ⏎ ");

export default class Data extends View {
  init(_props, cx) {
    this.file = props()?.file ?? null;
    this.error = null;
    this.kind = null; // "table" | "json"
    this.loaded = false;
    // Table
    this.header = [];
    this.rows = [];
    this.joined = [];
    this.numbers = [];
    this.widths = [];
    this.shown = []; // row indexes after filter and sort
    this.cur = 0; // position in shown
    this.col0 = 0; // first column drawn
    this.sort = null; // { col, dir }
    this.detail = false;
    this.summary = false; // the column chart under the table
    this.stats = null;
    this.statsKey = null; // which column and which view the stats are for
    this.version = 0; // bumps whenever the shown rows change
    this.viewH = 0;
    this.lastG = 0;
    this.copied = false;
    // JSON
    this.code = null;
    this.jsonError = null;

    this.handle = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.filter = InputState.new({ placeholder: "Filter rows · col:text for one column" });
    this.filter.on("change", (_e, cx) => { this.refilter(); cx.notify(); });
    this.filter.on("submit", (_e, cx) => { this.handle.focus(); cx.notify(); });

    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") { this.handle.focus(); cx.notify(); }
      }
    });
    if (!this.file) {
      this.error = 'No file: open this pane with props { file: "/abs/path.csv" }.';
      return;
    }
    this.watch(cx);
  }

  // Only call with a cx from cx.spawn: it is used after an await.
  async load(cx) {
    try {
      const text = await readTextFile(this.file);
      if (text === null) this.error = `Not found: ${this.file}`;
      else this.show(text);
    } catch (err) {
      this.error = `Can't read ${this.file}: ${err?.message ?? err}`;
    }
    cx.notify();
  }

  show(text) {
    this.error = null;
    this.loaded = true;
    if (text.includes("\0")) { this.error = "Binary file: nothing to show."; return; }
    const kind = kindOf(this.file, text);
    if (!kind) { this.error = "Not a CSV, TSV or JSON file."; return; }
    this.kind = kind.kind;
    if (kind.kind === "json") {
      const { text: pretty, error } = formatJson(text, kind.lines);
      this.jsonError = error;
      const value = pretty.length > JSON_MAX ? pretty.slice(0, JSON_MAX) + "\n… (truncated)" : pretty;
      if (this.code) { this.code.set_value(value); return; }
      const t = theme();
      this.code = EditorState.new({
        language: "json", readonly: true, value, folding: true,
        font_family: settings().font_family || "Menlo", font_size: FONT,
        syntax: { string: t.ansi2, number: t.ansi1, boolean: t.ansi5, constant: t.ansi5, keyword: t.ansi5, punctuation: t.dim, comment: t.dim, type: t.ansi4, variable: t.ansi4 },
      });
      return;
    }
    const all = parse(text, kind.sep);
    this.header = all[0] ?? [];
    this.rows = all.slice(1);
    const columns = Math.max(this.header.length, ...this.rows.slice(0, 500).map((r) => r.length));
    while (this.header.length < columns) this.header.push(`col ${this.header.length + 1}`);
    this.joined = this.rows.map((r) => r.join("\u0001").toLowerCase());
    this.numbers = numericColumns(this.rows, columns);
    this.widths = widths(this.header, this.rows);
    this.col0 = Math.min(this.col0, Math.max(0, columns - 1));
    this.refilter();
  }

  // Editors save in place or by renaming a temp file over it, so any batch
  // naming the file, or the whole folder, reloads.
  watch(cx) {
    const file = this.file;
    const dir = dirName(file);
    cx.spawn(async (cx) => {
      await this.load(cx);
      for (;;) {
        const paths = await watchFolder(dir);
        if (paths.some((p) => p === file || p === dir)) await this.load(cx);
      }
    });
  }

  refilter() {
    this.version += 1;
    const keep = this.shown[this.cur];
    this.shown = view(this.rows, this.joined, this.header, { query: this.filter.value(), sort: this.sort, numbers: this.numbers });
    const at = keep === undefined ? -1 : this.shown.indexOf(keep);
    this.cur = at >= 0 ? at : 0;
    this.scroll.scroll_to_item(this.cur, "center");
  }

  sortBy(col) {
    const dir = this.sort?.col !== col ? "asc" : this.sort.dir === "asc" ? "desc" : null;
    this.sort = dir ? { col, dir } : null;
    this.refilter();
  }

  moveTo(index) {
    this.cur = Math.max(0, Math.min(this.shown.length - 1, index));
    this.scroll.scroll_to_item(this.cur);
  }

  // Table keys; returns false when the key isn't ours.
  key(e, cx) {
    const m = e.modifiers;
    if (m.alt || m.platform) return false;
    const k = e.key;
    const half = Math.max(1, Math.floor(this.viewH / ROW_H / 2));
    if (m.control) {
      if (k === "d") this.moveTo(this.cur + half);
      else if (k === "u") this.moveTo(this.cur - half);
      else return false;
      return true;
    }
    if ((k === "g" && m.shift) || e.key_char === "G" || k === "end") this.moveTo(this.shown.length - 1);
    else if (k === "home") this.moveTo(0);
    else if (k === "g") {
      const now = Date.now();
      if (now - this.lastG < GG_MS) { this.lastG = 0; this.moveTo(0); }
      else this.lastG = now;
    } else if (k === "j" || k === "down") this.moveTo(this.cur + 1);
    else if (k === "k" || k === "up") this.moveTo(this.cur - 1);
    else if (k === "d" || k === "pagedown") this.moveTo(this.cur + half);
    else if (k === "u" || k === "pageup") this.moveTo(this.cur - half);
    else if (k === "l" || k === "right") this.col0 = Math.min(this.header.length - 1, this.col0 + 1);
    else if (k === "h" || k === "left") this.col0 = Math.max(0, this.col0 - 1);
    else if (k === "s") this.sortBy(this.col0);
    else if (k === "enter") this.detail = !this.detail;
    else if (k === "c") this.summary = !this.summary;
    else if (k === "escape" && this.detail) this.detail = false;
    else if (k === "/" || e.key_char === "/") this.filter.focus();
    else if (k === "y") {
      const row = this.rows[this.shown[this.cur]];
      if (!row) return true;
      cx.write_to_clipboard(row.join("\t"));
      this.copied = true;
      cx.spawn(async (cx) => { await cx.sleep(1200); this.copied = false; cx.notify(); });
    } else return false;
    return true;
  }

  // The columns from col0 on, as [index, width px].
  columns() {
    return this.header.slice(this.col0).map((_h, i) => [this.col0 + i, this.widths[this.col0 + i] * CHAR_W + CELL_PAD]);
  }

  cells(values, t, { head = false, selected = false } = {}) {
    return this.columns().map(([c, w]) => {
      const raw = values[c] ?? "";
      const arrow = head && this.sort?.col === c ? (this.sort.dir === "asc" ? " ↑" : " ↓") : "";
      const text = clip(oneLine(raw), this.widths[c] - arrow.length) + arrow;
      const right = !head && this.numbers[c];
      const charted = head && this.summary && c === this.col0;
      return div().w(w).flex_none().pr(CELL_PAD).overflow_hidden().whitespace_nowrap()
        .when(right, (el) => el.text_right())
        .text_color(charted ? t.accent : head ? t.foreground : right ? t.ansi6 : selected ? t.foreground : t.muted)
        .when(head, (el) => el.font_weight(600))
        .child(text);
    });
  }

  table(t) {
    const gutter = String(this.rows.length).length * CHAR_W + CELL_PAD;
    const mono = settings().font_family || "Menlo";
    const heads = this.cells(this.header, t, { head: true });
    const header = h_flex().flex_none().h(ROW_H + 4).px(10).items_center().border_b(1).border_color(t.border)
      .bg(t.surface).font_family(mono).text_size(FONT)
      .child(div().w(gutter).flex_none().text_color(t.dim).child("#"))
      .children(this.columns().map(([c, w], i) => div().id(`head-${c}`).flex_none().w(w).cursor_pointer().rounded(3)
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { this.sortBy(c); this.handle.focus(); cx.notify(); })
        .child(heads[i])));

    const list = v_virtual_list("rows", this.shown.length, ROW_H,
      (index) => String(this.shown[index]),
      (range) => {
        const out = [];
        for (let i = range.start; i < range.end; i++) {
          const r = this.shown[i];
          const on = i === this.cur;
          out.push(h_flex().h(ROW_H).px(10).items_center()
            .when(on, (el) => el.bg(t.selected))
            .when(!on && i % 2 === 1, (el) => el.bg(t.hover))
            .child(div().w(gutter).flex_none().text_color(t.dim).child(String(r + 1)))
            .children(this.cells(this.rows[r], t, { selected: on })));
        }
        return out;
      })
      .track_scroll(this.scroll)
      .on_item_click((key, cx) => {
        const at = this.shown.indexOf(Number(key));
        if (at >= 0) this.cur = at;
        this.handle.focus();
        cx.notify();
      })
      .size_full();

    const body = v_flex().relative().flex_1().min_h(0).font_family(mono).text_size(FONT)
      .on_size_change((size, cx) => {
        if (Math.round(size.height) === this.viewH) return;
        this.viewH = Math.round(size.height);
        cx.notify();
      })
      .child(this.shown.length ? list : div().p(16).text_color(t.dim).child(this.rows.length ? "No rows match the filter." : "No rows."))
      .child(Scrollbar.vertical("rows").absolute().inset_0());

    const row = this.rows[this.shown[this.cur]];
    const detail = this.detail && row
      ? v_flex().flex_none().max_h(260).overflow_y_scrollbar().id("detail").px(14).py(8).gap(3)
          .border_t(1).border_color(t.border).bg(t.surface).font_family(mono).text_size(FONT)
          .children(this.header.map((name, c) => h_flex().gap(12).items_start()
            .child(div().w(160).flex_none().truncate().text_color(t.dim).child(name))
            .child(div().flex_1().min_w(0).text_color(t.foreground).child(row[c] ?? ""))))
      : null;

    return [header, body, ...(this.summary && this.header.length ? [this.chart(t)] : []), ...(detail ? [detail] : [])];
  }

  // The first shown column, for the rows the filter keeps: a histogram for
  // numbers, the most common values for anything else.
  chart(t) {
    const col = this.col0;
    const key = `${col}|${this.version}`;
    if (this.statsKey !== key) {
      this.stats = summarize(this.rows, this.shown, col, this.numbers[col]);
      this.statsKey = key;
    }
    const s = this.stats;
    const facts = [`${formatNumber(s.count)} ${s.kind === "number" ? "numbers" : "values"}`];
    if (s.kind === "text") facts.push(`${formatNumber(s.distinct)} distinct`);
    if (s.blanks) facts.push(`${formatNumber(s.blanks)} blank`);
    if (s.other) facts.push(`${formatNumber(s.other)} not numbers`);
    const title = h_flex().gap(10).items_center().text_size(11)
      .child(div().text_color(t.accent).font_weight(600).whitespace_nowrap().child(this.header[col]))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(facts.join(" · ")))
      .child(div().text_color(t.dim).whitespace_nowrap().child("h/l column · c close"));

    let chart;
    if (s.kind === "number" && !s.bins.length) {
      chart = div().text_size(11).text_color(t.dim).child("No numbers in the shown rows.");
    } else if (s.kind === "number") {
      const peak = Math.max(...s.bins.map((b) => b.n));
      const stat = (label, value) => h_flex().gap(5)
        .child(div().text_color(t.dim).child(label))
        .child(div().text_color(t.foreground).child(formatNumber(value)));
      chart = v_flex().gap(4)
        .child(h_flex().h(96).gap(2).children(s.bins.map((b, i) => {
          const range = b.lo === b.hi ? formatNumber(b.lo) : `${formatNumber(b.lo)} – ${formatNumber(b.hi)}`;
          return v_flex().id(`bin-${i}`).flex_1().h_full().justify_end().rounded_t(2).hover((st) => st.bg(t.hover))
            .tooltip(`${range}: ${formatNumber(b.n)}`)
            .child(div().w_full().h(`${b.n ? Math.max(3, (100 * b.n) / peak) : 0}%`).rounded_t(2).bg(t.accent));
        })))
        .child(h_flex().justify_between().text_size(10.5).text_color(t.dim)
          .child(formatNumber(s.min)).child(formatNumber(s.max)))
        .child(h_flex().gap(16).text_size(11)
          .child(stat("min", s.min)).child(stat("median", s.median)).child(stat("mean", s.mean)).child(stat("max", s.max)));
    } else {
      const peak = s.top[0]?.n ?? 1;
      chart = v_flex().gap(3).text_size(11)
        .children(s.top.map((x, i) => h_flex().id(`top-${i}`).h(16).gap(8).items_center()
          .child(div().w(170).flex_none().truncate().text_color(t.foreground).child(oneLine(x.value)))
          .child(div().flex_1().h(10).child(div().h_full().w(`${Math.max(1, (100 * x.n) / peak)}%`).rounded(2).bg(t.accent)))
          .child(div().w(96).flex_none().text_right().whitespace_nowrap().text_color(t.muted)
            .child(`${formatNumber(x.n)} · ${Math.round((100 * x.n) / Math.max(1, s.count))}%`))))
        .when(s.rest > 0, (el) => el.child(div().text_color(t.dim)
          .child(`… ${formatNumber(s.rest)} more in ${formatNumber(s.distinct - s.top.length)} other values`)));
    }
    return v_flex().id("chart").flex_none().max_h(230).overflow_y_scrollbar().px(14).py(8).gap(8)
      .border_t(1).border_color(t.border).bg(t.surface).child(title).child(chart);
  }

  render(_cx) {
    const t = theme();
    const active = this.handle.is_focused();
    const name = this.file ? baseName(this.file) : "Data";
    const folder = this.file ? dirName(this.file).replace(/^\/Users\/[^/]+/, "~") : "";
    const isTable = !this.error && this.kind === "table";
    const stats = isTable
      ? `${this.shown.length === this.rows.length ? "" : `${this.shown.length} of `}${this.rows.length} rows · ${this.header.length} cols` +
        (this.col0 ? ` · from col ${this.col0 + 1}` : "")
      : this.kind === "json" ? (this.jsonError ? "not valid JSON" : "json") : "";

    const top = h_flex().flex_none().gap(8).px(14).py(6).items_center().border_b(1)
      .border_color(active ? t.accent : t.border).bg(t.chrome).text_size(11)
      .child(div().text_color(t.foreground).font_weight(600).whitespace_nowrap().child(name))
      .child(div().flex_1().min_w(0).text_color(t.dim).truncate().child(folder))
      .child(div().text_color(this.jsonError ? t.blocked : t.dim).whitespace_nowrap().child(this.copied ? "row copied" : stats));

    let content;
    if (this.error) content = [div().p(16).text_size(12).text_color(t.blocked).child(this.error)];
    else if (!this.loaded) content = [div().p(16).text_size(12).text_color(t.dim).child("Loading…")];
    else if (this.kind === "json") {
      content = [
        ...(this.jsonError ? [div().flex_none().px(14).py(6).text_size(11).text_color(t.blocked).bg(t.surface).child(`Shown as is: ${this.jsonError}`)] : []),
        Editor.new(this.code).flex_1().min_h(0),
      ];
    } else {
      content = [
        h_flex().flex_none().px(10).py(6).gap(8).items_center().border_b(1).border_color(t.border)
          .child(div().flex_1().min_w(0).child(Input.new(this.filter))),
        ...this.table(t),
        h_flex().flex_none().px(14).py(4).gap(10).text_size(10.5).text_color(t.dim).border_t(1).border_color(t.border)
          .child("j/k rows · h/l columns · / filter · s sort · c chart · enter detail · y copy row"),
      ];
    }

    return v_flex().id("data").size_full().bg(t.background).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape" && !this.handle.is_focused() && this.kind === "table") {
          this.handle.focus();
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (!isTable || !this.handle.is_focused()) return;
        if (this.key(e, cx)) { cx.stop_propagation(); cx.notify(); }
      })
      .child(top)
      .children(content);
  }
}
