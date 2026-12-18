// Harness icons for the threads layout's spaces list: one per coding agent
// running in a space (Claude Code, OpenCode, omp…), at the end of its row
// before the ahead/behind counts. scripts/herdr-app-setup copies this into
// mods/spaces-square-threads as agents.js.
//
// The icon uses the tab catalog's normalized mark and color, with a status badge
// (herdr-app/status/*.svg, copied in beside this file): a yellow spinner while
// working, a red cross when blocked (waiting on you), a green check when idle or
// done. Hovering names its thread (the agent's terminal title) and status;
// clicking goes to it.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, run } from "herdr";
import { programIcon } from "./program-icons.js";

const BADGES = "mods/spaces-square-threads";
const STATUS = { working: "working", blocked: "needs you", done: "done", idle: "idle" };
// Leading spinner and status glyphs some agents put in their title.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();

// Space id -> its agents' panes, in tab order.
export function agentsBySpace(spaceList) {
  const tabOf = {};
  for (const s of spaceList) for (const t of s.tabs ?? []) tabOf[t.id] = s.id;
  const out = {};
  for (const p of panes()) {
    const space = tabOf[p.tab];
    if (space && p.program?.agent && p.program.icon) (out[space] ??= []).push(p);
  }
  return out;
}

function threadName(p) {
  const title = clean(p.title);
  const pr = p.program;
  return title && title !== pr.name && title.toLowerCase() !== pr.key && !/^[~/]/.test(title) ? title : null;
}

export function agentMarks(list, t, id) {
  if (!list?.length) return null;
  // Cut out of the mark by a ring of the sidebar's colour, like the machine badges.
  const badge = (status) => {
    const [name, color] = status === "working" ? ["working", t.ansi3] : status === "blocked" ? ["blocked", t.ansi1] : ["done", t.ansi2];
    const icon = svg(`${BADGES}/status-${name}.svg`).size(9).text_color(color);
    return div().absolute().bottom(-3).right(-4).p(1).rounded(6).bg(t.chrome)
      .child(name === "working" ? icon.spin(900) : icon);
  };
  return h_flex().flex_none().gap(5).items_center().children(list.map((p) => {
    const pr = p.program;
    const glyph = programIcon(pr.key, 13, { ...pr, color: pr.color ?? t.foreground });
    const tip = [threadName(p) ?? pr.name, `${pr.name} · ${STATUS[p.status] ?? "idle"}`].join("\n");
    return div().id(`space-agent-${id}-${p.pane}`).relative().flex_none().cursor_pointer()
      .tooltip(tip)
      // The row selects its space on mouse up after its own mouse down; keep it out.
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run("pane.focus", { pane: p.pane });
      })
      .child(glyph)
      .child(badge(p.status));
  }));
}
