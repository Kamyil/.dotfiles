local M = {}

local palettes = {
  light = {
    base00 = "#fff8fb",
    base01 = "#fbf1f6",
    base02 = "#f3e5ee",
    base03 = "#7c6c8b",
    base04 = "#6b5a7a",
    base05 = "#2b1f36",
    base06 = "#2b1f36",
    base07 = "#2b1f36",
    base08 = "#d73155",
    base09 = "#b34e2b",
    base0A = "#8f6b00",
    base0B = "#268258",
    base0C = "#247c97",
    base0D = "#3f6fd6",
    base0E = "#8e36b8",
    base0F = "#c6193f",
    bg = "#fff8fb",
    surface = "#fbf1f6",
    text = "#2b1f36",
    accent = "#d9367f",
    secondary = "#936380",
    tertiary = "#a56e36",
    error = "#d93a5c",
    red = "#d73155",
    green = "#268258",
    yellow = "#8f6b00",
    blue = "#3f6fd6",
    magenta = "#8e36b8",
    cyan = "#247c97",
  },
  dark = {
    base00 = "#16121f",
    base01 = "#1e1828",
    base02 = "#2a2236",
    base03 = "#88779c",
    base04 = "#b8a6c4",
    base05 = "#f3e9f5",
    base06 = "#f3e9f5",
    base07 = "#f3e9f5",
    base08 = "#ff5c7a",
    base09 = "#ff9770",
    base0A = "#ffd166",
    base0B = "#5fd3a0",
    base0C = "#5bd6f0",
    base0D = "#6fa8ff",
    base0E = "#b653dd",
    base0F = "#ff859b",
    bg = "#16121f",
    surface = "#1e1828",
    text = "#f3e9f5",
    accent = "#ff4f9a",
    secondary = "#ffb0d2",
    tertiary = "#ffb44f",
    error = "#ff5c7a",
    red = "#ff5c7a",
    green = "#5fd3a0",
    yellow = "#ffd166",
    blue = "#6fa8ff",
    magenta = "#b653dd",
    cyan = "#5bd6f0",
  },
}

local state = _G.omniwm_state or {}
_G.omniwm_state = state

local see_through = {
  "Normal", "NormalNC", "SignColumn", "EndOfBuffer", "LineNr", "FoldColumn",
  "CursorLineNr", "CursorLineSign", "CursorLineFold",
}

local function picker_highlights(c)
  return {
    TelescopeNormal = { link = "NormalFloat" },
    TelescopeBorder = { link = "FloatBorder" },
    TelescopeTitle = { fg = c.bg, bg = c.base0D, bold = true },
    TelescopePromptPrefix = { fg = c.base0D },
    TelescopeSelection = { link = "CursorLine" },
    TelescopeMatching = { fg = c.base0A, bold = true },
    MiniPickNormal = { link = "NormalFloat" },
    MiniPickBorder = { link = "FloatBorder" },
    MiniPickBorderText = { fg = c.base0D, bold = true },
    MiniPickPrompt = { fg = c.base05 },
    MiniPickMatchCurrent = { link = "CursorLine" },
    MiniPickMatchRanges = { fg = c.base0A, bold = true },
  }
end

local function apply(opts)
  local background = vim.o.background
  local colors = palettes[background] or palettes.dark
  state.active = true
  state.background = background

  local scheme = {}
  for name, value in pairs(colors) do
    if name:match("^base0%x$") then
      scheme[name] = value
    end
  end
  local announced = false
  local watch = vim.api.nvim_create_autocmd("ColorScheme", {
    once = true,
    callback = function()
      announced = true
    end,
  })
  require("base16-colorscheme").setup(scheme)
  pcall(vim.api.nvim_del_autocmd, watch)
  if vim.o.background ~= background then
    vim.o.background = background
  end

  for group, spec in pairs(picker_highlights(colors)) do
    vim.api.nvim_set_hl(0, group, spec)
  end
  if opts.transparent then
    for _, group in ipairs(see_through) do
      local spec = vim.api.nvim_get_hl(0, { name = group, link = false })
      spec.bg, spec.ctermbg = nil, nil
      vim.api.nvim_set_hl(0, group, spec)
    end
  end

  vim.g.colors_name = "omniwm"
  if not announced then
    vim.api.nvim_exec_autocmds("ColorScheme", { pattern = "omniwm", modeline = false })
  end
  vim.api.nvim_exec_autocmds("User", { pattern = "OmniWMColors", modeline = false, data = vim.deepcopy(colors) })
end

function M.setup(opts)
  if state.busy then
    return
  end
  if opts ~= nil then
    state.opts = opts
  end
  state.busy = true
  local ok, problem = pcall(apply, state.opts or {})
  state.busy = false
  if not ok then
    error(problem, 0)
  end
end

local function reapply()
  if not state.active then
    return
  end
  local current = vim.g.colors_name
  if current ~= nil and current ~= "omniwm" then
    return
  end
  package.loaded["omniwm"] = nil
  local ok, omniwm = pcall(require, "omniwm")
  if ok then
    pcall(omniwm.setup)
  end
end

local events = vim.api.nvim_create_augroup("OmniWM", { clear = true })
vim.api.nvim_create_autocmd("Signal", { group = events, pattern = "SIGUSR1", callback = reapply })
vim.api.nvim_create_autocmd("OptionSet", {
  group = events,
  pattern = "background",
  callback = function()
    if state.background ~= vim.o.background then
      reapply()
    end
  end,
})

return M
