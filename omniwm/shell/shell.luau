-- OmniWM shell (top bar). Profiles inherit anything they omit from the
-- managed default/ profile, which OmniWM replaces on every update; keep
-- customisation here and in vice/.
return {
    profile = "vice",
    profiles = {
        vice = {
            theme = "vice",
            -- Lists replace the inherited ones. Dropped from the defaults:
            -- app-menu (the centre already names the app), notifications,
            -- and system-stats (Stats lives in the menu bar).
            leading = { "apple-menu", "workspaces", "scratchpads" },
            center = { "active-window" },
            trailing = {
                "media",
                "volume",
                "wifi",
                "battery-details",
                "control-center",
                "clock",
                "omniwm",
            },
            widgets = {
                -- "minimal" draws no number/icon divider, so every
                -- workspace is spaced the same way.
                workspaces = { indicator = "minimal" },
            },
        },
    },
}
