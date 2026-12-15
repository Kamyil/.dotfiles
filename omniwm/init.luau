--!strict
-- Hand-written OmniWM behaviour (ported from the retired AeroSpace config).
-- settings.luau is OmniWM-owned (the Settings window edits it in place);
-- keep custom logic here. Bindings in this file win over Settings chords.

local cmd = omniwm.cmd

-- Workspaces: Command+1..9,0 switches; Control+Shift+1..9,0 moves the
-- window and follows it, like AeroSpace's move-node-to-workspace + workspace.
local workspace_keys = { "1", "2", "3", "4", "5", "6", "7", "8", "9", "0" }

for index, key in workspace_keys do
    local workspace = tostring(index)

    omniwm.keymap.set("Command+" .. key, cmd.switchWorkspace(workspace), {
        label = "Workspace " .. workspace,
    })

    omniwm.keymap.set("Control+Shift+" .. key, function()
        omniwm.dispatch(cmd.moveToWorkspace(workspace))
        omniwm.dispatch(cmd.switchWorkspace(workspace))
    end, { label = "Move window to workspace " .. workspace })
end

-- Weekly note: focus the open one, otherwise create/open it.
-- Login zsh gives the script the Nix PATH (kitty, nvim).
local weekly_note_title = "weekly-note"

omniwm.keymap.set("Command+Shift+N", function(context)
    for _, window in context.windows or {} do
        if window.title and string.find(window.title, weekly_note_title, 1, true) then
            omniwm.dispatch("window", "focus", window.id)
            return
        end
    end
    omniwm.launch({ "/bin/zsh", "-lc", 'exec "$HOME/.dotfiles/scripts/open-weekly-note.sh"' })
end, { label = "Weekly note", reads = { "windows" } })

-- Window rules.
local workspace_rules = {
    ["com.kakao.KakaoTalkMac"] = "8",
    ["com.tdesktop.Telegram"] = "8",
    ["com.hnc.Discord"] = "8",
    ["com.clickup.desktop-app"] = "5",
    ["md.obsidian"] = "9",
}

for bundle_id, workspace in workspace_rules do
    omniwm.rule({
        bundleId = bundle_id,
        assignToWorkspace = workspace,
        assignToWorkspaceForAllWindows = true,
    })
end

local floating_apps = {
    "com.apple.weather",
    "com.apple.finder",
    "com.dygmalab.bazecor",
    -- Godot editor and running games share this id; games want their own size.
    "org.godotengine.godot",
}

for _, bundle_id in floating_apps do
    omniwm.rule({ bundleId = bundle_id, layout = "float" })
end

omniwm.rule({
    bundleId = "net.kovidgoyal.kitty",
    titleSubstring = weekly_note_title,
    layout = "float",
})

-- Picture in Picture follows the active workspace. OmniWM only leaves PiP
-- unmanaged for English titles in a fixed browser list, so Helium's Polish
-- "Obraz w obrazie" is otherwise parked with its workspace.
local pip_title_patterns = {
    "^[Pp]icture[ -][Ii]n[ -][Pp]icture$",
    "^Obraz w obrazie$",
}

local function is_pip_title(title: string?): boolean
    if not title then
        return false
    end
    for _, pattern in pip_title_patterns do
        if string.find(title, pattern) then
            return true
        end
    end
    return false
end

omniwm.rule({
    bundleId = "net.imput.helium",
    titleRegex = "^(Obraz w obrazie|Picture[ -]in[ -][Pp]icture)$",
    layout = "float",
})

omniwm.on("workspace.active", function(event)
    local target = event.name or event.id
    if not target then
        return
    end
    for _, window in event.windows or {} do
        if is_pip_title(window.title) and window.workspace ~= target and window.workspace ~= event.id then
            omniwm.dispatch("window", "move-to-workspace", window.id, target)
        end
    end
end, { reads = { "windows" } })
