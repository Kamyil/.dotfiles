// Copied into the square terminals pane header as wash.js by
// scripts/herdr-app-setup, which fills PANE_TINTS from artwork/catalog.json.
// A faint wash of the pane's program colour runs in from the header's left
// edge (the same colour as its tab mark), stronger on the focused pane, so
// panes side by side read apart at a glance.
import { div, PathBuilder, Background } from "gpui-kit";

const PANE_TINTS = {};
// The pane frame's corner (corner_radius 5) less its 1px border.
const CORNER = 4;
const FOCUSED_ALPHA = "2e";
const IDLE_ALPHA = "12";
// Where the wash has faded out, as a fraction of the header's width.
const REACH = 0.6;

const shape = () =>
  PathBuilder.fill()
    .move_to(0, CORNER)
    .arc_to(CORNER, CORNER, 0, false, true, CORNER, 0)
    .line_to("100%", 0)
    .line_to("100%", "100%")
    .line_to(0, "100%")
    .close()
    .build();

/** An absolute layer for a relative header; empty when the program has no colour. */
export function paneWash(p) {
  const color = PANE_TINTS[p.program?.key] ?? p.program?.color;
  if (!/^#[0-9a-f]{6}$/i.test(color ?? "")) return div();
  const from = Background.stop(color + (p.focused ? FOCUSED_ALPHA : IDLE_ALPHA), 0);
  const to = Background.stop(color + "00", REACH);
  return window
    .paint_path(shape(), Background.linear_gradient(90, from, to).color_space("oklab"))
    .absolute()
    .top(0)
    .left(0)
    .size_full();
}
