// Plan usage from scripts/agent-usage. It stays loaded in
// its layout block, refreshing in the background, and shows the last result
// (kept in localStorage) at once after a restart: no cold fetch on open.
// Click the header to refresh now. Shown by the threads layout
// (scripts/herdr-app-setup). The quest layout gives props { skin: "hud" }:
// limits show as mana left instead of usage.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { window as appWindow, exec, home, theme, props } from "herdr";
import { programIcon } from "./program-icons.js";

const REFRESH_MS = 5 * 60000;
const PROVIDERS = [
  { id: "claude", name: "Claude Code", url: "https://claude.ai/settings/usage" },
  { id: "codex", name: "Codex", url: "https://chatgpt.com/codex/cloud/settings/analytics#usage" },
  { id: "opencode-go", name: "OpenCode Go", icon: "opencode", url: "https://opencode.ai/console" },
];
const SELECTION_KEY = "usage-providers";

function until(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

const ago = (ms) => (ms < 60000 ? "now" : `${until(ms)} ago`);

export default class Usage extends View {
  init(_props, cx) {
    this.hud = props()?.skin === "hud";
    this.cacheKey = this.hud ? "usage-hud" : "usage";
    this.data = JSON.parse(localStorage.getItem(this.cacheKey) ?? "null");
    this.enabled = new Set(this.hud ? ["claude", "codex"] :
      JSON.parse(localStorage.getItem(SELECTION_KEY) ?? '["codex","opencode-go"]'));
    this.showSettings = false;
    this.refreshPending = false;
    this.busy = false;
    this.error = null;
    cx.spawn(async (cx) => {
      for (;;) {
        await this.refresh(cx);
        await cx.sleep(REFRESH_MS);
      }
    });
    cx.timer.every(60000, (cx) => cx.notify());
  }

  toggleProvider(id, cx) {
    const enabled = !this.enabled.delete(id);
    if (enabled) this.enabled.add(id);
    localStorage.setItem(SELECTION_KEY, JSON.stringify([...this.enabled]));
    cx.notify();
    if (enabled) {
      if (this.busy) this.refreshPending = true;
      else this.refresh(cx);
    }
  }

  providerSettings(t) {
    return v_flex()
      .child(div().px(10).py(7).text_size(11).text_color(t.dim).child("Show providers"))
      .children(PROVIDERS.map(({ id, name }) => h_flex()
        .id(`usage-toggle-${id}`).h(28).px(10).items_center().justify_between()
        .text_size(12).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.toggleProvider(id, cx))
        .child(name)
        .child(this.enabled.has(id) ? "☑" : "☐")));
  }

  async refresh(cx) {
    if (this.busy || !this.enabled.size) return;
    this.busy = true;
    cx.notify();
    try {
      const r = await exec(`${home()}/.dotfiles/scripts/agent-usage`, [...this.enabled]);
      if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `exit ${r.code}`);
      const fresh = JSON.parse(r.stdout);
      // Keep a provider's last numbers when only this fetch failed.
      for (const p of fresh.providers) {
        const old = this.data?.providers.find((o) => o.id === p.id);
        if (p.error && !p.limits.length && old?.limits.length) {
          Object.assign(p, { limits: old.limits, plan: old.plan });
        }
      }
      this.data = fresh;
      this.error = null;
      localStorage.setItem(this.cacheKey, JSON.stringify(fresh));
    } catch (e) {
      this.error = String(e.message ?? e);
    }
    this.busy = false;
    cx.notify();
    if (this.refreshPending) {
      this.refreshPending = false;
      await this.refresh(cx);
    }
  }

  bar(limit, now, t) {
    const pct = Math.max(0, Math.min(100, limit.percent));
    const color = pct >= 90 ? t.blocked : pct >= 70 ? t.working : t.accent;
    if (this.hud) return this.mana(limit, pct, now, t);
    return v_flex()
      .gap(3)
      .child(
        h_flex()
          .text_size(11)
          .child(div().flex_1().text_color(t.dim).child(limit.label))
          .child(div().text_color(t.foreground).child(`${Math.round(pct)}%`))
          .when(Boolean(limit.resets), (el) => el.child(div().w(64).text_right().text_color(t.dim).child(until(limit.resets - now)))),
      )
      .child(div().h(4).bg(t.hover).child(div().h_full().w(`${pct}%`).bg(color)));
  }

  // The hud skin: what's left of a limit, as a mana bar that drains.
  mana(limit, pct, now, t) {
    const left = 100 - Math.round(pct);
    const color = left <= 10 ? "#c2413a" : left <= 30 ? "#e0a84a" : "#3f7fd9";
    return v_flex()
      .gap(3)
      .child(
        h_flex()
          .text_size(11)
          .child(div().flex_1().text_color(t.dim).child(limit.label))
          .child(div().text_color(t.foreground).child(`${left}% left`))
          .when(Boolean(limit.resets), (el) => el.child(div().w(64).text_right().text_color(t.dim).child(until(limit.resets - now)))),
      )
      .child(div().h(7).border_1().border_color(t.border).bg("#0b0907").child(div().h_full().w(`${left}%`).bg(color)));
  }

  render(cx) {
    const t = theme();
    const now = Date.now();
    const providers = this.data?.providers ?? [];
    const status = !this.enabled.size ? "" : this.busy ? "refreshing…" : this.data ? ago(now - this.data.updated) : "";

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border(1)
      .border_color(t.border)
      // Matches the sidebar block's island_radius (scripts/herdr-app-setup).
      .rounded(8)
      .overflow_hidden()
      .child(
        h_flex()
          .items_center()
          .flex_none()
          .border_b(1)
          .border_color(t.border)
          .child(h_flex()
            .id("usage-refresh").flex_1().px(10).py(8)
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.refresh(cx))
            .tooltip("Refresh")
            .when(this.hud, (el) => el.gap(7).child(svg("mods/hud/icons/potion.svg").size(13).flex_none().text_color(t.accent)))
            .child(
              this.hud
                ? div().flex_1().text_size(11.5).font_bold().text_color(t.accent).child("MANA")
                : div().flex_1().text_size(11.5).font_medium().text_color(t.dim).child("Usage"),
            )
            .child(div().text_size(11).text_color(t.dim).child(status)),
          )
          .when(!this.hud, (el) => el.child(div().id("usage-settings").px(8).py(6)
            .cursor_pointer().rounded(4).text_color(this.showSettings ? t.accent : t.dim)
            .hover((s) => s.bg(t.hover)).tooltip("Usage providers")
            .on_click((_e, cx) => {
              this.showSettings = !this.showSettings;
              cx.notify();
            })
            .child(svg("mods/workspace-chrome/settings.svg").size(13)))),
      )
      .when(!this.showSettings && this.enabled.size > 0 && Boolean(this.error),
        (el) => el.child(div().px(10).pt(8).text_size(11).text_color(t.blocked).child(this.error)))
      .child(
        v_flex()
          .id("usage-list")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .children(this.showSettings ? [this.providerSettings(t)] : !this.enabled.size
            ? [div().px(10).py(8).text_size(11).text_color(t.dim).child("No providers selected")]
            : PROVIDERS.flatMap(({ id, url, icon }) => {
              if (!this.enabled.has(id)) return [];
              const p = providers.find((provider) => provider.id === id);
              if (!p) return [];
              // A cached percentage belongs to its original quota window.
              const limits = p.error || this.error
                ? p.limits.filter((l) => l.resets > now)
                : p.limits;
              return [v_flex()
                .flex_none()
                .px(10)
                .py(7)
                .gap(6)
                .id(`usage-provider-${p.id}`)
                .cursor_pointer()
                .hover((s) => s.bg(t.hover))
                .tooltip(`Open ${p.name} usage in browser`)
                .on_click(() => {
                  exec(appWindow().platform === "macos" ? "open" : "xdg-open", [url]);
                })
                .child(
                  h_flex()
                    .gap(7)
                    .items_center()
                    .child(programIcon(icon ?? p.id, 13, { icon: "icons/agent.svg", tint: true, color: t.foreground }))
                    .child(div().text_size(12).text_color(t.foreground).child(p.name))
                    .child(div().flex_1().text_size(11).text_color(t.dim).child(p.plan))
                    .when(Boolean(p.error || this.error) && limits.length > 0, (el) =>
                      el.child(div().text_size(11).text_color(t.dim).child("stale"))),
                )
                .when(Boolean(p.error), (el) => el.child(div().text_size(11).text_color(t.blocked).child(p.error)))
                .children(limits.map((l) => this.bar(l, now, t)))];
            }),
          ),
      );
  }
}
