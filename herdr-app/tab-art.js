// Injected into the threads bar by scripts/herdr-tab-art-setup.
// TAB_ART is generated from artwork/catalog.json with content-addressed paths.
const TAB_WIDTH = 180;
const TAB_HEIGHT = 42;
const TAB_EFFECTS = TAB_ART.__effects;
// The theme's canvas at an alpha ("b8"): dims a background tab's art into the window.
const canvasShade = (alpha) => theme().canvas.slice(0, 7) + alpha;

function tabArtwork(program) {
  const key = program?.key;
  return TAB_ART[key === "nh" ? "nix" : key] ?? null;
}

function tabScenery(p, active, height) {
  const art = tabArtwork(p?.program);
  const frame = div()
    .absolute()
    .inset(1)
    .rounded(5)
    .overflow_hidden();
  if (p?.program?.key === "shell") {
    return frame
      .child(image(TAB_EFFECTS["shell-steel"]).absolute().left(0).top(0).w(TAB_WIDTH).h(TAB_HEIGHT))
      .when(!active, (el) => el.child(div().absolute().inset_0().bg(canvasShade("66"))));
  }
  return frame.when(Boolean(art), (el) => el
    .bg(theme().surface)
    .when(!art.plain, (el) => el.child(image(art.background).absolute().left(0).top(-(84 - height) / 2).w(TAB_WIDTH).h(84)))
    .child(div().absolute().inset_0().bg(canvasShade(active ? "00" : "b8")))
    .child(image(TAB_EFFECTS.label).absolute().inset_0().w(TAB_WIDTH).h(height)));
}

// A program's mark from the catalog, else the app's own icon for it.
function tabMark(program, size) {
  const art = tabArtwork(program);
  if (art) return (art.multicolor ? image(art.icon) : svg(art.icon).text_color(art.color)).w(size).h(size);
  if (program?.icon) return (program.tint ? svg(program.icon).text_color(program.color ?? "#cbd8e5") : image(program.icon)).w(size).h(size);
  return div().w(size).h(size);
}

// The sidebar's status badges (herdr-app/status): a spinner while working, a
// cross when it needs you, a check when done; idle shows nothing.
const statusDot = (t, status, size, edge = 0) => {
  const path = status && status !== "idle" ? TAB_ART.__status[status] : null;
  if (!path) return null;
  const icon = svg(path).w(size).h(size).text_color(t[status]);
  return div().absolute().top(edge).right(edge).p(1).rounded_full().bg(C.tray)
    .child(status === "working" ? icon.spin(900) : icon);
};

const CREW_SHOWN = 2;
// Side by side, not overlapping: a later mark would cover the earlier one's dot.
const CREW_STEP = 20;
const CREW_LABEL = { working: "working", blocked: "needs you", done: "done", idle: "idle" };

// The other agents in the tab (the lead pane owns the art and the big icon):
// small marks after it, each with its own status dot, so a second
// harness in a background tab and its state show from outside. Clicking one
// focuses its pane.
function tabCrew(t, crew, active, tabId) {
  const shown = crew.slice(0, CREW_SHOWN);
  const more = crew.length - shown.length;
  const badge = (i) => div().absolute().left(i * CREW_STEP).top(3).w(18).h(18).rounded(4)
    .bg(canvasShade("e6")).border_1().border_color(t.border).flex().items_center().justify_center();
  return div().relative().flex_none().h(24).w((shown.length + (more > 0 ? 1 : 0)) * CREW_STEP - 2)
    .children(shown.map((a, i) => {
      const dot = statusDot(t, a.status, 7, -2);
      const title = String(a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
      return badge(i)
        .id(`threads-crew-${tabId}-${a.pane}`).cursor_pointer()
        .hover((s) => s.border_color(t.input))
        .tooltip(`${a.program?.name ?? a.app ?? "Agent"} · ${CREW_LABEL[a.status] ?? a.status}${title ? `\n${title}` : ""}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); run("pane.focus", { pane: a.pane }); })
        .child(tabMark(a.program, 13).opacity(active ? 1 : 0.6))
        .when(Boolean(dot), (el) => el.child(dot));
    }))
    .when(more > 0, (el) => el.child(badge(shown.length).text_size(10).font_weight(700)
      .text_color(t.muted).child(`+${more}`)));
}

function tabLead(t, p, active) {
  const art = tabArtwork(p?.program);
  if (!art) return tile(t, p);
  const icon = p?.program?.key === "shell" ? image(TAB_EFFECTS["shell-prompt"])
    : art.multicolor ? image(art.icon) : svg(art.icon).text_color(art.color);
  const dot = statusDot(t, p?.status, 8);
  return div()
    .relative()
    .flex_none()
    .w(24)
    .h(24)
    .flex()
    .items_center()
    .justify_center()
    .child(icon.w(22).h(22).opacity(active ? 1 : 0.45))
    .when(Boolean(dot), (el) => el.child(dot));
}

function tabIllustration(t, p, active, crew = [], tabId = "") {
  const lead = tabLead(t, p, active);
  if (!crew.length) return lead;
  return h_flex().flex_none().items_center().gap(3).child(lead).child(tabCrew(t, crew, active, tabId));
}
