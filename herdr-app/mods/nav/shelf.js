import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, focused, hc, openOverlay, panes, props, run, setShared, shared, spaces, terminals, theme } from "herdr";

// Minimized terminals: parked panes that live as bottom-right chips (shelf),
// open as floating windows (show) with a compact header (floatHeader) and a
// corner grip (resizeGrip). Records persist per terminal address in shared
// state; geometry is stored in px once someone resizes. Screen text (peeks,
// resize snapshots) stays in module memory, never in persisted shared state.
const KEY = "nav.minimized";
const HEAD = 28;
const FOOT = 12;
const MIN = { width: 360, height: 200 };
const EDGE = 8; // keep a resized window this far inside the viewport
const DRAG = 3; // px of travel before a press on the grip becomes a resize
const records = () => shared(KEY) ?? {};

export function minimize(space, pane) {
  const tab = space.tabs.find((t) => t.id === pane.tab);
  const name = tab?.panes === 1 && tab.named ? tab.name : null;
  const saved = records();
  setShared(KEY, { ...saved, [pane.terminal]: { ...saved[pane.terminal], space: space.id, name, used: Date.now() } });
}

function liveTerm(address) {
  return terminals().find((x) => x.address === address && x.state === "live") ?? null;
}

function titleOf(address, term = liveTerm(address)) {
  return records()[address]?.name || term?.title || term?.program?.name || address;
}

function icon(program, t, size = 14) {
  if (!program?.icon) return div().flex_none().font_semibold().text_size(size - 3).text_color(t.accent).child(">_");
  return program.tint ? svg(program.icon).flex_none().size(size).text_color(t.accent) : image(program.icon).flex_none().w(size).h(size);
}

// Last `count` non-blank-tailed lines of a screen read.
function tail(text, count) {
  const lines = text.split(/\r?\n/).map((line) => line.trimEnd());
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines.slice(-count);
}

function px(value, total) {
  return value <= 1 ? value * total : value;
}

// Window IDs are only valid for the current layout, unlike parked terminals.
export function clearWindows() {
  const saved = records();
  if (!Object.values(saved).some((rec) => rec.overlay)) return;
  const next = { ...saved };
  for (const [address, rec] of Object.entries(saved)) {
    if (rec.overlay) next[address] = { ...rec, overlay: null, returnPane: null };
  }
  setShared(KEY, next);
}

function hide(address, overlay) {
  const saved = records();
  const { returnPane, space } = saved[address];
  setShared(KEY, { ...saved, [address]: { ...saved[address], overlay: null, returnPane: null, used: Date.now() } });
  closeOverlay(overlay);
  if (returnPane && spaces().some((s) => s.active && s.id === space) && panes().some((p) => p.pane === returnPane)) {
    run("pane.focus", { pane: returnPane });
  }
}

export function toggleMinimize() {
  const space = spaces().find((s) => s.active);
  if (!space) return false;
  const saved = records();
  const live = terminals();
  let latest;
  for (const [address, rec] of Object.entries(saved)) {
    if (rec.space !== space.id || !live.some((t) => t.address === address && t.state === "live")) continue;
    if (!latest || (rec.used ?? 0) >= (saved[latest].used ?? 0)) latest = address;
  }
  if (!latest) return false;
  if (saved[latest].overlay) hide(latest, saved[latest].overlay);
  else show(latest, undefined, true);
  return true;
}

// Only dialogs take keyboard focus on open. Chip clicks and Detach use a
// draggable window; only a resize supplies its top-left position.
function show(address, at, keyboard = false) {
  const saved = records();
  const returnPane = saved[address]?.overlay ? saved[address].returnPane : focused()?.pane;
  const { width = 0.54, height = 0.48 } = saved[address] ?? {};
  const children = [
    { type: "block", size: { px: HEAD }, content: { mod: "nav", props: { role: "float-head", address, keyboard } } },
    { type: "block", padding: [4, 8], content: { terminal: address } },
  ];
  if (!keyboard) children.push({ type: "block", size: { px: FOOT }, content: { mod: "nav", props: { role: "float-grip", address } } });
  const mode = keyboard ? { kind: "dialog", modal: true }
    : { kind: "window", key: `nav.terminal.${address}`, ...(at ? { at } : {}) };
  const overlay = openOverlay({ ...mode, width, height, layout: { type: "column", children } });
  setShared(KEY, { ...saved, [address]: { ...saved[address], overlay, returnPane, used: Date.now() } });
}

function backToTab(address, overlay) {
  closeOverlay(overlay);
  run("terminal.keep", { terminal: address, place: "tab" });
  const next = { ...records() };
  delete next[address];
  setShared(KEY, next);
}

function headBar(t, term, title) {
  return h_flex().flex_none().h(HEAD).w_full().items_center().pl(10).pr(4).gap(8)
    .bg(t.chrome ?? t.raised).border_b_1().border_color(t.border)
    .text_size(12).text_color(t.foreground)
    .child(icon(term?.program, t))
    .child(div().flex_1().min_w(0).truncate().font_semibold().child(title));
}

export function floatHeader() {
  const { address, overlay, keyboard } = props();
  const t = theme();
  const term = liveTerm(address);
  // Controls stop the press so it doesn't start a window drag; the rest of the
  // bar drags the window (Herdr's own window behavior).
  const action = (id, glyph, tip, act) => h_flex().id(id).flex_none().w(24).h(20).rounded(5)
    .items_center().justify_center().text_size(13).text_color(t.dim).cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(() => act())
    .child(glyph);
  return headBar(t, term, titleOf(address, term))
    .when(!keyboard, (bar) => bar.cursor_grab())
    // Double-clicking the bar puts the window away, like a macOS title bar.
    .on_mouse_down("left", ({ click_count }) => {
      if (click_count === 2) hide(address, overlay);
    })
    .when(keyboard, (bar) => bar.child(action("float-detach", "↗", "Detach into draggable window", () => {
      closeOverlay(overlay);
      show(address);
    })))
    .child(action("float-tab", "↩", "Back to tab", () => backToTab(address, overlay)))
    .child(action("float-min", "−", "Minimize", () => hide(address, overlay)));
}

function gripDots(color) {
  const dot = (on) => div().size(2).rounded_full().when(on, (d) => d.bg(color));
  const row = (a, b, c) => h_flex().gap(2).child(dot(a)).child(dot(b)).child(dot(c));
  return v_flex().gap(2).child(row(false, false, true)).child(row(false, true, true)).child(row(true, true, true));
}

export function resizeGrip() {
  const { address, overlay } = props();
  const t = theme();
  return h_flex().size_full().justify_end().items_end()
    .child(h_flex().id("resize-corner").w(20).h(FOOT).pr(3).pb(3).justify_end().items_end()
      .cursor_nwse_resize().opacity(0.55).hover((s) => s.opacity(1))
      .child(gripDots(t.dim))
      .on_mouse_down("left", ({ position, bounds }, cx) => {
        cx.stop_propagation();
        const viewport = window.viewport_size();
        const saved = records()[address] ?? {};
        const width = px(saved.width ?? 0.54, viewport.width);
        const height = px(saved.height ?? 0.48, viewport.height);
        // The grip sits in the window's bottom-right corner; its box gives the
        // window's top left without asking Herdr where the window is.
        const right = bounds ? bounds.x + bounds.width : position.x;
        const bottom = bounds ? bounds.y + bounds.height : position.y;
        // Moves only reach hovered elements, so a transparent layer takes the
        // pointer for the gesture. The window itself stays until the pointer
        // actually moves: a stray click on the grip changes nothing.
        openOverlay({ mod: "nav", kind: "window", frame: "none", at: { x: 0, y: 0 }, width: 1, height: 1,
          props: { role: "float-resize", address, window: overlay,
            left: Math.max(0, right - width), top: Math.max(0, bottom - height),
            width, height, start: position } });
      }));
}

// Called from the resize layer's init: snapshot the screen once, so the proxy
// window shows the terminal's text instead of an empty outline.
export function initResize(view, p, cx) {
  view.gesture = { pointer: null, live: false, done: false, lines: [] };
  const address = p?.address;
  if (!address) return;
  cx.spawn(async (cx) => {
    const result = await hc(["read", address]).catch(() => null);
    if (!result || result.code !== 0 || view.gesture.done) return;
    view.gesture.lines = tail(result.stdout, 200);
    cx.notify();
  });
}

export function resizeLayer(view) {
  const { address, window: win, left, top, width, height, start, overlay } = props();
  const g = view.gesture;
  const viewport = window.viewport_size();
  const size = (pointer) => {
    const p = pointer ?? start;
    return {
      width: Math.round(Math.min(viewport.width - left - EDGE, Math.max(MIN.width, width + p.x - start.x))),
      height: Math.round(Math.min(viewport.height - top - EDGE, Math.max(MIN.height, height + p.y - start.y))),
    };
  };
  // One exit for release, a stray press, or the pointer leaving the app: the
  // layer can never outlive the gesture, and the terminal remounts once.
  const finish = (pointer) => {
    if (g.done) return;
    g.done = true;
    closeOverlay(overlay);
    if (!g.live) return;
    const saved = records();
    if (saved[address]) setShared(KEY, { ...saved, [address]: { ...saved[address], ...size(pointer ?? g.pointer) } });
    if (liveTerm(address)) show(address, { x: Math.round(left), y: Math.round(top) });
  };
  const layer = div().id("resize-layer").size_full().relative().cursor_nwse_resize()
    .on_mouse_move(({ position }, cx) => {
      g.pointer = position;
      if (!g.live && Math.hypot(position.x - start.x, position.y - start.y) >= DRAG) {
        // Swap the real window for a proxy at the same place: it follows the
        // pointer every frame for the price of a plain view, not a terminal.
        g.live = true;
        closeOverlay(win);
      }
      if (g.live) cx.notify();
    })
    .on_mouse_up("left", ({ position }, cx) => {
      cx.stop_propagation();
      finish(position);
    })
    .on_mouse_down("left", ({ position }, cx) => {
      cx.stop_propagation();
      finish(position);
    })
    .on_hover((inside) => {
      if (!inside) finish(null);
    });
  if (!g.live) return layer;
  const t = theme();
  const term = liveTerm(address);
  const now = size(g.pointer);
  return layer.child(v_flex().absolute().left(left).top(top).w(now.width).h(now.height)
    .rounded(8).border_1().border_color(t.accent).bg(t.background).shadow_lg().overflow_hidden()
    .child(headBar(t, term, titleOf(address, term)))
    .child(v_flex().flex_1().min_h(0).px(8).py(4).justify_end().overflow_hidden()
      .font_family("monospace").text_size(12).text_color(t.foreground).opacity(0.7)
      .children(g.lines.slice(-Math.ceil(now.height / 12)).map((line) => div().flex_none().whitespace_nowrap().child(line || " "))))
    .child(h_flex().flex_none().h(FOOT).w_full().justify_end().items_end().pr(3).pb(3)
      .child(gripDots(t.accent)))
    .child(div().absolute().right(24).bottom(4).px(6).py(1).rounded(4)
      .bg(t.raised).border_1().border_color(t.border)
      .text_size(11).text_color(t.dim).child(`${now.width} × ${now.height}`)));
}

// Hover peek: after a short dwell, read the screen and keep it fresh about once
// a second while the pointer stays on the chip.
let peek = null;
function setPeek(address, entered, cx) {
  if (!entered) {
    if (peek?.address === address) {
      peek = null;
      cx.notify();
    }
    return;
  }
  if (peek?.address === address) return;
  const request = { address, lines: [] };
  peek = request;
  cx.notify();
  cx.spawn(async (cx) => {
    await cx.sleep(260);
    while (peek === request) {
      const result = await hc(["read", address]).catch(() => null);
      if (peek !== request) return;
      if (result?.code === 0) {
        const lines = tail(result.stdout, 10);
        if (lines.join("\n") !== request.lines.join("\n")) {
          request.lines = lines;
          cx.notify();
        }
      }
      await cx.sleep(1000);
    }
  });
}

const CHIP_WIDTH = 208;
const CHIP_HEIGHT = 38;

function chipScenery(art, shell, label) {
  const frame = div().absolute().inset_0().rounded(7).overflow_hidden();
  if (!art.background) return frame.bg(art.color + "22");
  const height = CHIP_WIDTH * (shell ? 42 : 84) / 180;
  return frame
    .child(image(art.background).absolute().left(0).top((CHIP_HEIGHT - height) / 2).w(CHIP_WIDTH).h(height))
    .child(div().absolute().inset_0().bg("#080b1255"))
    .child(image(label).absolute().inset_0().size_full());
}

export function shelf() {
  const saved = records();
  const addresses = Object.keys(saved);
  if (!addresses.length) {
    peek = null;
    return div();
  }
  const all = spaces();
  const active = all.find((s) => s.active);
  if (!active) {
    peek = null;
    return div();
  }
  const t = theme();
  const live = terminals();
  const scenery = shared("threads.scenery") ?? {};
  const chips = [];
  let shown = null;
  for (const address of addresses) {
    const rec = saved[address];
    // Keep parked servers reachable even if their original space was closed.
    if (rec.space !== active.id && all.some((s) => s.id === rec.space)) continue;
    const term = live.find((x) => x.address === address && x.state === "live");
    if (!term) continue;
    const title = titleOf(address, term);
    if (peek?.address === address) shown = { term, title };
    const key = term.program?.key;
    const art = scenery.programs?.[key === "nh" ? "nix" : key];
    chips.push(h_flex().id(`min-${address}`).relative().items_center().w(CHIP_WIDTH).h(CHIP_HEIGHT).rounded(7)
      .cursor_pointer().text_size(13).text_color(art ? "#f2f4f8" : t.foreground)
      .bg(art ? "#10151e" : t.raised).border_1().border_color(art ? art.color + "55" : t.border)
      .hover((s) => s.bg(t.hover).border_color(art?.color ?? t.accent))
      .on_hover((entered, cx) => setPeek(address, entered, cx))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        setPeek(address, false, cx);
        show(address);
      })
      .when(Boolean(art), (el) => el.child(chipScenery(art, key === "shell", scenery.label)))
      .child(h_flex().relative().w_full().items_center().gap(8).pl(10).pr(art?.background ? 30 : 10)
        .child(icon(term.program, t, 17))
        .child(div().flex_1().min_w(0).truncate().font_semibold().child(title))));
  }
  // The hovered chip went away (space switch, terminal ended): drop its peek.
  if (peek && !shown) peek = null;
  if (!chips.length) return div();
  const lines = shown ? peek.lines : [];
  // Herdr already insets floating blocks 12px and frames them with 5px vertically.
  return v_flex().items_end().gap(2).my(-5)
    .when(lines.length > 0, (col) => col.child(v_flex().w(380).rounded(8).overflow_hidden()
      .bg(t.background).border_1().border_color(t.border).shadow_md()
      .child(h_flex().h(24).px(8).gap(6).items_center().bg(t.chrome ?? t.raised)
        .border_b_1().border_color(t.border).text_size(11).text_color(t.dim)
        .child(icon(shown.term.program, t, 12))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(shown.title))
        .child(div().flex_none().child("click to open")))
      .child(v_flex().px(10).py(8).gap(1).font_family("monospace").text_size(12).text_color(t.foreground)
        .children(lines.map((line) => div().truncate().child(line || " "))))))
    .children(chips);
}
