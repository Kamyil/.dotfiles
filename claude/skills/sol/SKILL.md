---
name: sol
description: Call GPT-6.2 Sol (OpenAI, via Codex CLI) from any project. Use for a second opinion or independent review from another model, a parallel worker on a separate task, or native raster image generation (icons, illustrations, mockups); also whenever the user mentions Sol, GPT or Codex.
---

# Sol

Sol is GPT-6.2 Sol running headlessly in Codex CLI through the wrapper `~/.claude/skills/sol/sol`. It works in one project directory under a sandbox and returns a single final message.

## Calling

Run the wrapper with Bash `run_in_background: true`. A run takes one to five minutes, and the completion notification carries the output.

```sh
~/.claude/skills/sol/sol -C "$PWD" <<'EOF'
<self-contained brief>
EOF
```

Run `~/.claude/skills/sol/sol --help` for the flags: `--write`, `--effort`, `--image`, `--run-dir`.

- **Read-only** (default) fits reviews, second opinions, research and analysis.
- **`--write`** lets Sol edit files inside `-C` and create scratch files in its run dir; everything else stays read-only. Image generation needs it whenever the image must land in the project. Give a writing Sol its own git worktree or its own files, because two agents editing one tree collide.
- **`--effort high`** suits hard reasoning; `medium` is the default.

## The brief

Sol sees only the brief and the files, nothing of this conversation. Write the brief like a hand-off to a capable stranger:

- the goal and why it matters;
- the exact paths to read or change;
- the constraints and decisions already made;
- the done-criterion;
- the shape of the final message (findings with `path:line`, a JSON object, a verdict plus reasons).

For a second opinion, give the question and the evidence, and leave out your own conclusion so the answer stays independent.

## Images

Sol has a native image tool. Ask for the subject, style, size and background, and name the project path to save to (needs `--write`). Without `--write`, ask for the absolute path of the generated file, which Codex keeps under `~/.codex/generated_images/`. Open the image with Read before you show or use it.

## Results

- stdout is Sol's final message. Treat it as a colleague's claim: verify files, diffs and facts before you repeat them to the user.
- The `sol: run dir <path>` line on stderr points to `events.jsonl` (commands Sol ran), `stderr.log` and `last.md`.
- Exit status 0 with a final message means Sol finished. Otherwise read `stderr.log`. Auth problems mean the user runs `! codex login`.

## Limits

- The network stays open in both modes.
- The wrapper disables ChatGPT connectors (GitHub, Sites), Codex memories and Computer Use, because they act outside the sandbox.
- `events.jsonl` omits some tool calls: always the image tool, sometimes shell commands Sol reports running. The files on disk are the evidence.
