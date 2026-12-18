// Preserve Herdr’s click actions and machine login shortcut.
import { View, div, image, Background, PathBuilder } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run } from "herdr";

const root = "mods/dotfiles-alerts/";
const styles = {
  success: ["#65efb9", "nvim"],
  warning: ["#ffc66b", "git"],
  error: ["#ff7584", "claude"],
  info: ["#a6acff", "omp"],
};

// Keep the panorama at the tabs' native aspect ratio. Fade its left edge
// under the copy, leaving the right-hand landmark in full color.
function landscape(scene) {
  const shape = PathBuilder.fill().move_to(0, 0).line_to("100%", 0)
    .line_to("100%", "100%").line_to(0, "100%").close().build();
  const fade = Background.linear_gradient(90, "#0b101d", "#0b101d00");
  return div().absolute().right(0).top(0).bottom(0).w(180).overflow_hidden()
    .child(image(root + scene + ".png").absolute().right(0).top(-11).w(180).h(84))
    .child(window.paint_path(shape, fade).absolute().inset_0().size_full());
}

export default class Toast extends View {
  render(cx) {
    const p = props() ?? {};
    const level = Object.hasOwn(styles, p.level) ? p.level : "info";
    const [accent, scene] = styles[level];
    const login = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? "");
    const command = login ? `hc machine login ${login[1]}` : null;
    return h_flex()
      .id("toast")
      .relative().size_full().rounded(6).overflow_hidden()
      .border_1().border_color(accent + "75").bg("#0b101d")
      .items_center().pl(13).pr(60).gap(11).cursor_pointer()
      .hover((s) => s.border_color(accent))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(landscape(scene))
      .child(div().relative().flex_none().size(26)
        .child(image(p.icon || root + level + ".svg").w(26).h(26)))
      .child(
        v_flex().relative().gap(2)
          .flex_1().min_w(0)
          .overflow_hidden()
          .child(div().truncate().tooltip(p.title ?? "").font_semibold().text_size(13).text_color("#ffffff").child(login ? `${login[1]} needs a login: run` : p.title ?? ""))
          .when(!login && Boolean(p.body), (el) => el.child(div().truncate().tooltip(p.body ?? "").text_size(12).text_color("#c4cfe2").child(p.body ?? "")))
          .when(Boolean(login), (el) => el.child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().tooltip(command).text_size(12).text_color("#c4cfe2").child(command))
            .child(div().id("toast-login-copy").flex_none().px(6).py(3).rounded(4).bg(accent + "33")
              .text_size(12).text_color("#ffffff").cursor_pointer().hover(s => s.bg("#303753"))
              .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(command); this.copied = true; cx.notify(); })
              .child(this.copied ? "Copied" : "Copy")))),
      );
  }
}
