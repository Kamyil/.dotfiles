# .dotfiles

A cross-platform dotfiles repository for macOS and NixOS.

Application configs live at the repository root. Nix installs packages and links those configs into `$HOME`, so most edits take effect without a rebuild.

## Desktop showcase

NixOS running Hyprland, Quickshell, Kitty, and the widgets configured here.

![NixOS desktop with a dark Japanese landscape wallpaper](assets/desktop/desktop.png)

| Fastfetch | Calendar |
| --- | --- |
| ![Fastfetch in Kitty](assets/desktop/fastfetch.png) | ![Quickshell calendar widget](assets/desktop/calendar.png) |

![NixOS desktop with the system resources widget open](assets/desktop/system-resources.png)

## Architecture

[`nix/flake.nix`](nix/flake.nix) defines both systems. Each system combines platform settings with the same Home Manager configuration.

```mermaid
flowchart TD
    F["nix/flake.nix"]
    F --> M["macOS<br/>nix/macos.nix"]
    F --> N["NixOS<br/>nix/nixos.nix"]
    N --> H["Host settings<br/>nixos/configuration.nix"]
    M --> S["Shared Home Manager<br/>nix/shared.nix"]
    N --> S
    S --> P["Packages and shell integration<br/>nix/home/"]
    S --> L["Live config links<br/>nix/symlinks.nix"]
    S --> Z["Live Zsh code<br/>zsh/"]
```

- **macOS:** nix-darwin, Homebrew, system defaults, and macOS packages.
- **NixOS:** host settings, Hyprland, Linux packages, and sops-nix.
- **Shared:** shell tools, Home Manager packages, live Zsh code under `zsh/`, and links to root-level configs.
- **Local overlays:** packages for `opencode`, `omp`, `claude-code`, and `codex` in `nix/overlays/`. Bump every harness to its latest release with [`scripts/update-harnesses`](scripts/update-harnesses) (optionally name a subset, e.g. `scripts/update-harnesses codex omp`); it runs the per-harness updaters `scripts/update-{opencode,omp,claude-code,codex}-overlay.sh` (each also usable alone with `<version|latest>`, refreshing every platform hash) and then `nix flake check --no-build`. The Codex updater refreshes both CLI and code-mode host hashes for every supported platform before writing the overlay.
- **Herdr app and core:** release-binary packages in [`nix/packages/herdr-app.nix`](nix/packages/herdr-app.nix) and [`nix/packages/herdr-core.nix`](nix/packages/herdr-core.nix). Bump them with `scripts/update-herdr-packages.sh <app|core> <version|latest>`, or `scripts/update-herdr-packages.sh all` for both at latest.
  After installing a new app release, launch it once to refresh its bundled mods, then rerun [`scripts/herdr-app-setup`](scripts/herdr-app-setup) to regenerate the custom layouts and mods. All four custom layouts use [color-coded notifications](herdr-app/mods/alerts) and the [minimized terminal shelf](herdr-app/mods/nav/shelf.js).
  On macOS, Threads uses Herdr's native window blur behind the tab strip and panel gaps; tabs, sidebar panels, and terminals stay opaque.
  Threads uses the Oh My Pi session name for tab titles, without the run-state glyph. Manual Herdr tab names take precedence.

## How live configuration reload works

Home Manager creates out-of-store symlinks from `$HOME` to this checkout. Applications therefore read the repository files directly.

```mermaid
flowchart LR
    R["Repository config"] -->|symlink| H["$HOME config path"]
    H --> A["Application"]
    E["Edit file"] --> R
    B["Nix rebuild"] -->|packages + links| H
```

Link definitions live in [`nix/symlinks.nix`](nix/symlinks.nix):

- `commonLinks` applies everywhere.
- `darwinLinks` contains macOS-only apps.
- `linuxLinks` contains NixOS-only apps.
- Activation adopts matching files, backs up conflicting real files under `~/.local/state/home-manager/dotfile-backups`, and refuses unrelated symlinks.

Edit a linked config directly. Rebuild only after changing packages or links.

## KeePassXC on malinka

The authoritative database is `//10.10.0.1/keepass/passwords.kdbx`.
Connect the malinka WireGuard tunnel before opening it. No database copies
or synchronization jobs are created by this configuration.

### ThinkPad

NixOS mounts the share on demand at `/mnt/keepass`. Boot does not wait for
the Pi. A mount attempt times out after 15 seconds if the Pi is unavailable.
The numeric address avoids depending on split DNS.

Create the credentials file once, outside this repository:

```sh
sudo install -d -m 0700 /etc/keepass
sudo test -e /etc/keepass/credentials || sudo install -m 0600 /dev/null /etc/keepass/credentials
sudoedit /etc/keepass/credentials
```

Enter these two lines in the editor, substituting your **SMB password**:

```ini
username=kamil
password=YOUR_SMB_PASSWORD
```

Never put that file or its contents in Git or a Nix expression.
Apply the configuration:

```sh
sudo nixos-rebuild switch --flake ~/.dotfiles/nix#nixos
stat /mnt/keepass/passwords.kdbx
findmnt /mnt/keepass
```

Open `/mnt/keepass/passwords.kdbx` in KeePassXC and use that entry thereafter.
If a mount failed while the VPN was down, reconnect and retry. To clear a
failed unit immediately, run `sudo systemctl reset-failed mnt-keepass.mount`.

### Mac

Connect to `smb://kamil@10.10.0.1/keepass` once using Finder's Connect to
Server, and save the SMB password in Keychain. The IP-based URL may need a
separate saved credential from an existing `malinka.lan` connection.

After `sudo darwin-rebuild switch --flake ~/.dotfiles/nix`, the user launch
agent `org.nix-community.home.keepass-mount` mounts the share at login and
on the existing VPN wake/network events. It skips an already mounted
`/Volumes/keepass` and checks SMB reachability before asking NetFS to mount.
It does not start the VPN itself.

Open `/Volumes/keepass/passwords.kdbx` in KeePassXC. To trigger mounting
manually after connecting the VPN:

```sh
launchctl kickstart gui/$(id -u)/org.nix-community.home.keepass-mount
stat /Volumes/keepass/passwords.kdbx
```

Mount errors appear in `~/Library/Logs/keepass-mount.log`.

### Existing databases and backups

Before switching, compare any local database with the Pi database in
KeePassXC and merge missing changes deliberately. This setup does not
overwrite or delete `~/passwords.kdbx`, or change KeePassXC's saved history.
Remove stale recent-file entries after checking their contents.

Avoid editing from both computers at once. Automatic mounting does not
resolve concurrent edits.

## Repository layout

```text
.
├── nix/                 # Flake, systems, Home Manager, overlays
├── nixos/               # NixOS host settings
├── nvim/ kitty/ ...     # Application configs
├── zsh/                 # Live aliases and shell functions
├── claude/skills/       # Global Claude Code skills, linked into ~/.claude/skills
├── scripts/             # Setup and workflow helpers
├── docs/                # Setup and recovery guides
└── README.md
```

Each app config is a root-level sibling rather than part of a second `config/` tree. For example, `$HOME/.config/kitty` links to `kitty/`.

## Tool and platform matrix

The package sets are intentionally split into common, macOS, and NixOS layers. “Equivalent” means the same role is covered by another program on the other platform; it does not imply identical behavior or configuration format.

### Shared on macOS and NixOS

| Role | Tool(s) | Configuration |
| --- | --- | --- |
| Shell and prompt | zsh, Starship, Atuin | [`zsh`](nix/shared.nix), [`starship/`](starship), [`atuin/`](atuin) |
| Editor and terminal workflow | Neovim, Kitty, herdr, Herdr app | [`nvim/`](nvim), [`kitty/`](kitty), [`herdr/`](herdr), [`herdr-app/`](herdr-app) (apply with [`scripts/herdr-app-setup`](scripts/herdr-app-setup) after Herdr's first start; the `threads` layout lists each machine's agent threads (Mac, thinkpad: chips switch, the script runs on that machine) with their live Herdr agent status from [`scripts/agent-threads`](scripts/agent-threads) and plan usage from [`scripts/agent-usage`](scripts/agent-usage), and each space's branch badge (or Switch branch in its right-click menu) drops a searchable branch switcher from [`herdr-app/mods/branches`](herdr-app/mods/branches); the `quest` layout is the same sidebar dressed as a game HUD, with Play/Stop for the focused Godot project, its run log and commit XP from [`herdr-app/mods/hud`](herdr-app/mods/hud); the `threads` tab bar has fixed 180 × 42px illustrated tabs with horizontal scrolling and edge fades ([artwork and contact sheets](herdr-app/artwork/README.md), apply just this treatment with [`scripts/herdr-tab-art-setup`](scripts/herdr-tab-art-setup), undo with `--restore`); other layouts keep the app-icon cards from [`herdr-app/cards`](herdr-app/cards) via [`herdr-app/programs.json`](herdr-app/programs.json); the experimental read-only [`transcript` mod](herdr-app/mods/transcript) renders Claude and omp session logs as Markdown beside an agent terminal and opens with the `transcript` shell function; the [`md` mod](herdr-app/mods/md) renders a Markdown file in a pane beside nvim, re-rendering on save, and opens with `<leader>mp` or `:HerdrMarkdownPreview`; the [`data` mod](herdr-app/mods/data) shows CSV/TSV as a filterable, sortable table and JSON indented with folding, opening with `dv FILE` or `<leader>mp` on such a buffer) |
| Files and text | ripgrep, fd, eza, bat, jq, yq, yazi, tree | mostly command-line defaults; [`bat/`](bat) |
| Git and review | Git, Git Extras, tig, lazygit, difftastic, hunk, lumen | [`lazygit/`](lazygit), [`hunk/`](hunk) |
| Agentic coding | oh-my-pi (`omp`) primary; OpenCode fallback; Claude Code calls GPT-6.2 Sol through Codex with the global `sol` skill | [`pi/`](pi), [`omp/`](omp) (incl. MCP servers), [`opencode/`](opencode), [`claude/skills/sol`](claude/skills/sol) (sandboxed `codex exec` wrapper, linked to `~/.claude/skills/sol`) |
| SQL workflow | vim-dadbod, vim-dadbod-ui, vim-dadbod-completion in Neovim | [`nvim/init.lua`](nvim/init.lua) |
| Networking and transfer | curl, wget, OpenSSH, rsync, socat, WireGuard | shell configuration |
| Terminal UI and utilities | btop, htop, fastfetch, superfile, lazydocker, tldr | [`btop/`](btop), [`superfile/`](superfile) |
| Terminal/workflow CLIs | herdr, worktrunk, lazyjira | [`herdr/`](herdr), [`worktrunk/`](worktrunk) |
| Browser tooling | qutebrowser (available fallback) | Nix package; no repository-specific configuration |
| Nix package discovery | nix-index, comma | Weekly prebuilt nix-index database |
| Notes sync | Git on a timer (launchd / systemd user timer, every 10 min) | [`scripts/second-brain-sync.sh`](scripts/second-brain-sync.sh) commits `~/second-brain`, rebases on its upstream (`malinka`), and pushes; it notifies on conflicts and skips quietly when Malinka is unreachable. Timers in [`nix/home/second-brain-sync.nix`](nix/home/second-brain-sync.nix); logs in `~/Library/Logs/second-brain-sync.log` or `journalctl --user -u second-brain-sync` |

SQL work is intentionally handled inside Neovim with the Dadbod plugins. Harlequin and Rainfrog were tried and removed from the package sets.

For agentic work, **oh-my-pi (`omp`) is the primary harness** and **OpenCode is the fallback**. Claude Code and Codex are also installed from local overlays; the `sol` skill calls Codex.

### macOS-specific

| Role | Tool(s) | Linux/NixOS counterpart |
| --- | --- | --- |
| System integration | nix-darwin | NixOS modules (`nix/nixos.nix`, `nixos/configuration.nix`) |
| Window manager / compositor | OmniWM (`omniwm/`) | Hyprland |
| Desktop shell / status bar | macOS menu bar | Quickshell |
| Terminal apps | Kitty, WezTerm, Ghostty, Alacritty | Alacritty, Kitty, WezTerm (shared where enabled) |
| Virtualization | OrbStack, QEMU, UTM | QEMU, Podman, Docker |
| GUI application delivery | Homebrew brews, casks, and Mac App Store apps (`masApps`) | Nix packages and NixOS modules |
| Audio transcription | Parakeet MLX (`transcribe <audio-file>`, TDT 0.6B v3) | NixOS uses the INT8 Parakeet v3 model through sherpa-onnx |
| Voice dictation | Hex (`anomalyco/tap/hex` cask) | Hex 3.4.0 from the upstream flake's Home Manager module; hold `F9` in Hyprland |
| Desktop applications | Chromium, Firefox, Thunderbird, Signal, Obsidian, Postman, Vicinae | Chromium, Firefox, Thunderbird, Signal, Obsidian, qutebrowser, Vicinae (package availability differs) |

The primary macOS browser is **Helium**, installed outside this flake. Chromium, Firefox, and qutebrowser remain declaratively installed fallbacks.

macOS Homebrew is used for GUI applications and tools that are unavailable or inconvenient in the current Nix package set. The authoritative list is in [`nix/macos.nix`](nix/macos.nix); `onActivation.cleanup = "uninstall"` removes casks that are no longer declared, so hand-installed apps should be adopted there as casks or `masApps`.

Blender is installed through the Homebrew cask on macOS and the Linux Home Manager package list on NixOS.

### NixOS-specific

| Role | Tool(s) | macOS counterpart |
| --- | --- | --- |
| Desktop compositor | Hyprland | OmniWM |
| Desktop shell and launcher | Quickshell, Vicinae (`Super+Space`, Home Manager `programs.vicinae` from the upstream flake), Walker and Elephant for Omarchy menus | Vicinae |
| Desktop notifications | Dunst | macOS Notification Center |
| Lock screen and idle desktop | Hyprlock, Hypridle | macOS screen lock / system behavior |
| Audio and graphics | PipeWire, Pulse compatibility, EasyEffects global processing, XWayland | CoreAudio and native macOS display stack |
| Network and Bluetooth controls | Quickshell panels; impala and bluetuith as fallbacks | macOS system UI or third-party GUI tools |
| Container stack | Docker, Podman, Compose, buildx | OrbStack |
| Linux development | gcc, nixd, nightly Rust, Zig, PHP, Go | clang/Xcode toolchain, rustup, same language tools |
| Screenshot and clipboard | Omasnap, Satty fallback, grim, slurp, wl-clipboard | macOS screenshot and clipboard tools |
| GUI files and media | Thunar with GVfs, Tumbler, and video thumbnails; imv for images; mpv and VLC for video (`Super+E` or `finder` opens Thunar) | Finder, Preview, QuickTime Player, VLC |
| Keyboard remapping | kmonad | macOS keyboard shortcuts / QMK Toolbox |
| Linux fonts/cursors | JetBrains Mono, Lexend, Capitaine cursors | Nerd fonts and macOS font management |
| Laptop firmware and power | fwupd, thermald, power-profiles-daemon | Vendor firmware tools and macOS power management |
| Boot console | bootvine (`services.bootvine` from the upstream flake): live systemd job tree from the initrd, LUKS prompt included; mask with `systemd.mask=bootvine.service` at the boot menu | Apple boot screen |

## Installing NixOS from scratch

The NixOS host supports a mostly one-command bare-metal installation through
[Disko](https://github.com/nix-community/disko) and
[nixos-anywhere](https://github.com/nix-community/nixos-anywhere). The only
manual choices left are the target over SSH, the disk to erase, and the two
passwords that must not be committed.

The declared layout in [`nixos/disk-config.nix`](nixos/disk-config.nix) creates:

- a 1 GiB UEFI system partition mounted at `/boot`;
- a LUKS2-encrypted partition using the remaining space;
- an ext4 root filesystem inside LUKS.

### 1. Boot the target laptop

Boot the official NixOS installer, connect it to the network, and run:

```sh
sudo passwd nixos
ip -brief address
ls -l /dev/disk/by-id/
```

The temporary `nixos` password only grants the installer SSH access. Prefer the
stable whole-disk path under `/dev/disk/by-id/`; do not select a partition path.

### 2. Run the installer from this checkout

Commit the configuration you want to install, then run from macOS or Linux:

```sh
./scripts/install-nixos-anywhere.sh \
  --target nixos@192.168.1.50 \
  --disk /dev/disk/by-id/nvme-YOUR_DRIVE
```

The script shows the exact disk and requires typing it back before anything is
destroyed. It then prompts locally for:

1. the LUKS passphrase used at boot;
2. the `kamil` login password.

Plaintext passwords are held only in temporary mode-0600 files and removed when
the command exits. The login password is stored on the target as a yescrypt
hash. The first available local public key (`id_ed25519.pub`, `id_ecdsa.pub`, or
`id_rsa.pub`) is authorized for `kamil`; override it with `--public-key PATH`.

The installation:

1. stages committed `HEAD`, excluding ignored files and untracked secrets;
2. persists that checkout as `/home/kamil/.dotfiles` with UID/GID 1000;
3. replaces [`nixos/install-disk`](nixos/install-disk) in the staged checkout;
4. generates target hardware settings with `--no-filesystems`, leaving Disko
   as the single owner of partitions and mounts;
5. partitions, formats, installs, and reboots through nixos-anywhere.

Preview argument validation and the generated command without connecting to or
changing a target:

```sh
./scripts/install-nixos-anywhere.sh \
  --target nixos@192.168.1.50 \
  --disk /dev/nvme0n1 \
  --dry-run
```

`--yes` skips only the disk-name confirmation; password prompts remain. Use
`--identity PATH` when the installer requires a specific SSH private key.

After the first login, inspect and commit the generated
`nixos/hardware-configuration.nix`, `nixos/install-disk`, and
`nixos/bootstrap.nix` changes if this machine should become the repository's
canonical NixOS host.

### Bootable USB workflow

The custom USB image embeds committed `HEAD` and a passphrase-encrypted private
home-directory payload. Create a staging directory whose contents should become
`/home/kamil`; symlinks and special files are rejected:

```sh
mkdir -p ~/installer-private/.ssh ~/installer-private/.local/share/fonts
cp ~/.ssh/id_ed25519{,.pub} ~/installer-private/.ssh/
cp -R ~/.local/share/fonts/PAID-FONT ~/installer-private/.local/share/fonts/
./scripts/create-installer-vault.sh \
  --source ~/installer-private \
  --output ~/nixos-installer-vault.age
```

Build the ISO from a clean, committed checkout:

```sh
./scripts/build-nixos-installer.sh \
  --vault ~/nixos-installer-vault.age \
  --out-link result-installer
```

The image is under `result-installer/iso/`. Building an x86_64 NixOS ISO
requires an x86_64-linux builder; an aarch64-darwin machine needs a configured
Linux remote/VM builder.

After boot, the installer starts on tty1, checks network access, offers `nmtui`
when necessary, asks which fixed disk to erase, and retains the exact disk-name
confirmation. It then prompts for the vault, LUKS, and login passphrases before
installing and rebooting. The current image is **online**: the repository and
encrypted vault are embedded, but target package closures are downloaded from
the configured Nix caches.

The decrypted vault archive exists only below `/run` in the live installer.
Archive paths and member types are validated before extraction; SSH directories
are installed as mode 0700, private files as 0600, and public keys as 0644.

> **Destructive boundary:** Disko erases the entire value passed to `--disk`.
> Target/disk selection cannot safely be inferred when more than one drive is
> present, so the installer deliberately requires both.

## Applying the configurations
On macOS, nix-homebrew installs or adopts the Apple Silicon Homebrew prefix before nix-darwin applies the declared formulae, casks, and taps.

From the repository root:

```sh
# macOS
nh darwin switch ./nix # or `nrs` alias

# NixOS
nh os switch ./nix # or `nrs` alias
```

For the first rebuild on a machine where `nh` is not installed yet, bootstrap with the native command:

```sh
# macOS
sudo darwin-rebuild switch --flake ./nix

# NixOS
sudo nixos-rebuild switch --flake ./nix
```

Each platform uses the matching `nh` rebuild command: `nh darwin switch` on macOS and `nh os switch` on NixOS. A rebuild installs or updates packages and recreates the declared symlink topology. Editing a linked root-level configuration afterward is immediately visible without another rebuild.

## Adding a new configuration

1. Create a root-level directory or file named after the application.
2. Add the desired `$HOME` target to the appropriate set in [`nix/symlinks.nix`](nix/symlinks.nix). Reserve direct `home.file` declarations for Nix-store-owned files rather than repository dotfiles.
3. Use `commonLinks` for both platforms; use `darwinLinks` or `linuxLinks` when the application is platform-specific.
4. Rebuild once to create the link, then edit the root-level source directly.

Keep generated state, caches, and machine-specific secrets out of the repository unless the relevant application deliberately requires them.
