// Parked spaces for the threads layout's spaces list: work you're waiting on
// (an offer out with a customer) stays open, with its tabs, agents and
// scrollback, but leaves the list. scripts/herdr-app-setup copies this into
// mods/spaces-square-threads and mods/menu-square-threads as parking.js; the
// space's right-click menu has Park / Unpark.
//
// Parking is only ever by hand. Each machine's group ends with a folded
// "Parked · N" row; open, it lists that machine's parked spaces, dimmed, with
// how long ago each was parked on hover. A parked space that's blocked or done
// lights a dot on the folded row, so nothing waiting there goes unseen. The
// shown space stays in its group's parked list, which opens while it's shown.
//
// Stored in shared("spaces.parked") as { spaceId: parkedAtMs }, so it survives
// restarts and every mod copy sees it; which machines' lists are open is this
// copy's localStorage.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { shared, setShared } from "herdr";

export const KEY = "spaces.parked";
const RAIL_CELL = 32;
const LOUD = ["blocked", "done"];

export function parked() {
  const value = shared(KEY);
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function togglePark(id) {
  const next = { ...parked() };
  if (id in next) delete next[id];
  else next[id] = Date.now();
  setShared(KEY, next);
}

function ago(at) {
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60000));
  const steps = [[60 * 24 * 7, "week"], [60 * 24, "day"], [60, "hour"], [1, "minute"]];
  const [size, unit] = steps.find(([size]) => minutes >= size) ?? [1, "minute"];
  const n = Math.max(1, Math.floor(minutes / size));
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

// Worktree rows hang under their main checkout's row; once parking splits a
// group, each part redraws its own branch lines, and a worktree whose checkout
// isn't in the same part stands alone.
function retree(rows) {
  const out = rows.map((r) => ({ ...r }));
  out.forEach((r, i) => {
    if (!r.tree) return;
    let head = i - 1;
    while (head >= 0 && out[head].tree) head -= 1;
    if (head < 0 || out[head].g?.repo !== r.g?.repo) { r.tree = null; return; }
    r.tree = out[i + 1]?.tree ? "├─" : "└─";
  });
  return out;
}

export default class Parking {
  constructor() {
    try { this.open = new Set(JSON.parse(localStorage.getItem("spaces.parked.open") ?? "[]")); }
    catch { this.open = new Set(); }
  }

  toggle(key, cx) {
    this.open.has(key) ? this.open.delete(key) : this.open.add(key);
    try { localStorage.setItem("spaces.parked.open", JSON.stringify([...this.open])); } catch {}
    cx.notify();
  }

  // One machine's rows (m: null for this computer) as list children:
  // { items, active } where active is the shown space's index among items, or -1.
  lay(m, rows, draw, t, collapsed) {
    const marks = parked();
    // A worktree under a parked checkout goes with it.
    let headParked = false;
    const isParked = rows.map((r) => {
      if (!r.tree) headParked = r.w.id in marks;
      return r.w.id in marks || (Boolean(r.tree) && headParked);
    });
    const live = retree(rows.filter((_r, i) => !isParked[i]));
    const away = retree(rows.filter((_r, i) => isParked[i]));
    const items = live.map(draw);
    let active = live.findIndex((r) => r.w.active);
    if (!away.length) return { items, active };

    const key = m ?? "local";
    const holdsActive = away.some((r) => r.w.active);
    const open = this.open.has(key) || holdsActive;
    const loud = away.map((r) => r.w.status).find((s) => s === "blocked") ?? away.map((r) => r.w.status).find((s) => LOUD.includes(s));
    const dot = loud ? div().size(6).rounded(3).flex_none().bg(t[loud] ?? t.accent) : null;
    const label = `${away.length} parked${loud ? ` · one ${loud === "blocked" ? "needs you" : "is done"}` : ""}`;
    const head = collapsed
      ? h_flex().flex_none().justify_center().child(h_flex().id(`parked-${key}`).relative().mt(4).w(RAIL_CELL).h(24).rounded(5)
          .justify_center().items_center().text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip(label).on_click((_e, cx) => this.toggle(key, cx))
          .child(svg("mods/workspace-chrome/archive.svg").size(12))
          .when(Boolean(dot), (el) => el.child(div().absolute().right(6).top(4).child(dot))))
      : h_flex().id(`parked-${key}`).h(24).mt(2).flex_none().px(8).gap(7).items_center().rounded(5)
          .text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip(open ? "Hide parked spaces" : label).on_click((_e, cx) => this.toggle(key, cx))
          .child(svg("mods/workspace-chrome/archive.svg").size(12).flex_none())
          .child(div().flex_1().truncate().child(`Parked · ${away.length}`))
          .when(Boolean(dot), (el) => el.child(dot))
          .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none());
    items.push(head);
    if (!open) return { items, active };
    if (holdsActive) active = items.length + away.findIndex((r) => r.w.active);
    for (const r of away) {
      const at = marks[r.w.id];
      items.push(div().id(`parked-row-${r.w.id}`).flex_none().when(!r.w.active, (el) => el.opacity(0.7))
        .tooltip(at ? `Parked ${ago(at)} ago` : "Parked with its checkout").child(draw(r)));
    }
    return { items, active };
  }
}
