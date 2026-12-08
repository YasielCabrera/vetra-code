# Install Vetra Code

Vetra Code runs coding agents on your computer and lets you control them from its
desktop or web app. Set up the machine where the agents will work first.

## Requirements

You need an installed, authenticated provider before starting a thread. You can
launch Vetra Code and configure providers afterwards.

## Command line

Vetra Code does not publish a command-line installer or a `vetra` package yet.
Build the server from a checkout of the Vetra Code repository with Node.js 26.12.1 and pnpm:

```bash
pnpm install && pnpm build:desktop
node apps/server/dist/bin.mjs
```

This starts the server and opens the web app. Where these guides show
`vetra <command>`, run `node apps/server/dist/bin.mjs <command>` from the checkout.

Run `vetra help` or `vetra --help` for the full reference. To start in a new working
directory, use an explicit path such as `vetra ./my-project`. A bare directory name
is accepted only if it already exists.

If `vetra` or `vetra start` reports an already running server, run the `vetra pair`
command it names and open the pairing URL to connect to that server. Stop it
before starting a replacement, or use a different `--base-dir` for an
independent server.

`vetra update` and the background service do not apply to a server run this way;
update it with `git pull` and a rebuild.

## Desktop app

Download the installer for your platform from the
[latest release](https://github.com/YasielCabrera/vetra-code/releases/latest):
the `.dmg` for macOS on Apple Silicon, the `.AppImage` or `.deb` for Linux x64,
or the `.exe` for Windows x64. The app then updates itself from new releases.
Versions 0.1.0 and 0.45.0 do not: replace them once with a newer release.

The Windows and Linux installers are not signed yet, so the first launch needs
one extra step:

- Windows: when SmartScreen shows **Windows protected your PC**, choose
  **More info**, then **Run anyway**.
- Linux: make the AppImage executable with `chmod +x Vetra-Code-*.AppImage`.

To run the desktop app from a checkout instead, run `pnpm build:desktop`, then
`pnpm start:desktop`.

### The `vetra` command

The desktop app includes the `vetra` command-line tool. A new install sets it up
on first launch; after an update, or any time, choose **Install** next to
**vetra command** in **Settings → About**. On macOS and Linux it adds a `vetra` link
in `~/.local/bin` (or `~/bin`); on Windows it adds the app's command folder to
your `PATH`. Open a new terminal afterwards. If the folder is not on your
`PATH`, **Add to PATH** on the Welcome page or in **Settings → About** adds one
line to your shell's startup file. **Remove** takes it off, and the app does not
add it again. If you already have another `vetra`, it stays as it is.

### Windows Subsystem for Linux

Choose a WSL distro in **Settings → Connections** to run agents and projects
there. Install the provider CLIs inside that distro. Vetra Code installs its own
server runtime there automatically; the first launch after an app update can
take longer.

### Open a project from a terminal

With the desktop app already running on the same machine:

```bash
vetra app
```

This opens a new thread for the current directory, adding the project if needed.
Pass a path, such as `vetra app ../my-project`, to open another directory. It requires
the desktop app, so a standalone server or an SSH session is not enough. If the
command cannot reach the app, start or update the desktop app and try again.

## Providers

Open **Settings → Providers** (web or desktop), select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**.

| Provider         | Install and authenticate                                                                                                                | Guide                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**        | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**       | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**   | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**  | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**     | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**         | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**           | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**    | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**           | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **ACP Registry** | Add GitHub Copilot and other agents in **Settings → Providers → Add provider → Show more**.                                             | [ACP](./providers-acp.md)                 |

- **Binary path**: If a CLI isn't on the server's `PATH` (common with version managers), set **Binary path** in the provider's settings.
- **Updates**: Click **Update now** on outdated provider cards (supports Homebrew, mise `latest`, npm/pnpm/Yarn/Bun/Volta/Vite+, or the CLI's own updater; update Nix, Chocolatey, or pinned mise installs manually).
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a provider works in its CLI but Vetra Code reports a timeout while checking it,
allow more time in the Vetra Code server's environment. For example, give Codex and
Claude readiness checks 60 seconds:

```bash
VETRA_CODEX_PROBE_TIMEOUT_MS=60000 VETRA_CLAUDE_PROBE_TIMEOUT_MS=60000 vetra serve
```

For a remote environment, set these on the machine running the Vetra Code server.
Keep them in your launcher or service configuration to retain them across
updates, then restart the server. For systemd, add
`Environment=VETRA_CODEX_PROBE_TIMEOUT_MS=60000` under `[Service]` in a service
override, reload systemd, and restart the service. Provider instances can also
set their own overrides in Settings → Providers.

Each variable extends that provider's readiness-probe deadlines; a phase whose
default is already longer keeps its default. Providers with several phases can
take longer than one deadline in total. Values must be whole milliseconds no
greater than 2147483647; unset or invalid values keep the defaults.

| Provider     | Environment variable                  |
| ------------ | ------------------------------------- |
| Codex        | `VETRA_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `VETRA_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `VETRA_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `VETRA_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `VETRA_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `VETRA_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `VETRA_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `VETRA_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `VETRA_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `VETRA_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

Longer deadlines also take longer to report a stalled check. These overrides
cover readiness and discovery, including OpenCode server startup. Usage and
config enrichment retain their own shorter limits. Turn execution, package
installation, update checks, and shutdown limits keep their existing behavior.

## Next steps

- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): choose when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Running in the background](./background-service.md): keep a Linux or macOS host available.
- [Updating Vetra Code](./updating.md): update the app and connected servers.
- [Managed policy](./managed-policy.md): configure Vetra Code for everyone on a machine.
