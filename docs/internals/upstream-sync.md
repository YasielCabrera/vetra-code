# Syncing upstream T3 Code

> For maintainers. Using Vetra Code? See [docs/user](../user/).

Vetra Code is a fork of [pingdotgg/t3code](https://github.com/pingdotgg/t3code). We keep that
repository as Git remote `upstream` so we can take bugfixes and new execution-runtime features
without giving up Vetra identity, and without talking to T3 cloud, auth, analytics, or update
infrastructure.

This is a recurring process. Do not raw-merge `upstream/main`. Use
[`scripts/sync-upstream.sh`](../../scripts/sync-upstream.sh), then complete the human review in this
doc. The script is mechanical. The review is the rest of the job.

## Why a script exists

The fork deleted whole trees (mobile, marketing), owns its GitHub Actions outright, and renames a
small set of product identity strings. A plain `git merge` therefore:

- restores deleted apps and upstream's workflows;
- reintroduces `T3 Code`, `T3CODE_*`, `t3.json`, `com.t3tools.*` application ids, and the other
  identity spellings mapped below;
- can re-enable Clerk, relay, and PostHog, or repoint the desktop updater, at destinations we do
  not own.

The script merges, prunes the trees we deleted on purpose, resets the Actions trees to ours, and
re-applies that rename to files the merge actually changed. Anything it cannot decide is left as a
real conflict.

What the script deliberately does **not** rename is everything else. Workspace packages, import
paths, internal symbols, file paths, and scratch directories all keep upstream's `t3*` names. That
is why roughly half the files this fork touches are byte-identical to upstream and can never
conflict. Renaming one of them back is the easiest way to make every future sync expensive again:
the fork once carried the `@vetra-code/*` scope, and import lines alone accounted for about half of
all merge conflicts.

## Git layout

| Ref             | Role                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `upstream`      | `https://github.com/pingdotgg/t3code.git`. Fetch-only source of T3 Code.                            |
| `upstream/main` | The T3 Code default branch we sync from. It is the only mirror of upstream; there is no local copy. |
| `main`          | The Vetra product branch. Merge upstream _into this branch_; feature branches start and land here.  |
| `origin`        | `YasielCabrera/vetra-code`, public. `main` pushes here and tracks `origin/main`, never `upstream`.  |

Confirm remotes before the first sync on a machine:

```bash
git remote -v
```

If `upstream` is missing:

```bash
git remote add upstream https://github.com/pingdotgg/t3code.git
git fetch upstream --prune --no-tags
```

Run the sync on `main`.

## What we take, drop, and keep disabled

### Take

Upstream changes to the execution runtime we still run:

- provider adapters and orchestration;
- checkpoints, Git, files, terminal, preview;
- typed contracts and client-runtime behavior;
- bugfixes and features in `apps/server`, `apps/web`, `apps/desktop`, and `packages/*` that are not
  T3-product-specific.

After the merge, those changes must appear under Vetra names (`Vetra Code`, `@t3tools/*`,
`VETRA_*`, `vetra.json`, `~/.vetra-code`, `vetra://`, and so on).

### Drop

Surfaces this fork deleted and will not ship:

| Path                                                                         | Why                               |
| ---------------------------------------------------------------------------- | --------------------------------- |
| `.agents/skills/test-t3-mobile/`                                             | Mobile-only testing skill.        |
| `.github/ISSUE_TEMPLATE/via-triage.yml`, `.github/triage/`                   | Vetra-owned support workflow.     |
| `.agents/skills/contribution-triage/`, `.github/TRIAGE_EXEMPTIONS.td`        | Vetra-owned PR moderation.        |
| `apps/mobile/`                                                               | Mobile client removed.            |
| `apps/marketing/`                                                            | Marketing site removed.           |
| `apps/server/src/cli/triage*`                                                | Files issues in T3's repo.        |
| `scripts/mobile-showcase*` and `scripts/mobile-native-static-check*`         | Mobile-only tooling.              |
| `t3.json`                                                                    | Replaced by `vetra.json`.         |
| `docs/user/mobile-*`, `docs/operations/android-notifications.md`             | Mobile-only guidance.             |
| `docs/internals/11_mobile-*`, `12_mobile-*`, `13_mobile-*`                   | Mobile-only internals.            |
| `TRADEMARK.md`                                                               | Asserts T3 Tools, Inc.'s marks.   |
| `docs/operations/02_connect-setup.md`                                        | Written for T3's Clerk and relay. |
| `patches/*react-navigation*`, `patches/*react-native*`, and `patches/*expo*` | Mobile dependency patches.        |
| `apps/web/src/components/NightlyMobileBeta.tsx`                              | Promotes T3's beta mobile app.    |

The script's `PRUNE_PATHS` / `PRUNE_GLOBS` lists are the source of truth for the mechanical drop.
If upstream adds a new file inside those trees, the prune pass deletes it again. If upstream adds a
_new_ tree we also do not want, extend the lists rather than deleting by hand every sync.

### Own

The fork owns `CONTRIBUTING.md`, `.github/workflows/`, `.github/actions/`, and `.github/scripts/` outright and does not
track upstream's GitHub Actions, which run on paid runners and publish to services we do not own.
After the merge, the script resets those paths to exactly what `main` has: upstream edits and new
workflows never land, and conflicts there resolve to ours. To adopt an upstream workflow idea, port
it by hand into our own workflow.

Contribution eligibility stays Vetra policy; upstream policy changes do not land automatically.

### Keep disabled until Vetra owns the destination

Auth, cloud, analytics, and auto-update code may still exist in the tree. That is fine. Runtime
must not send users, tokens, or events to T3 until we configure Vetra-owned replacements.

| Concern                     | Vetra policy                                                                            | How it is gated today                                                                                                                                                                                                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clerk / hosted auth         | Off until we have our own Clerk application and OAuth callbacks.                        | Cloud UI and Clerk providers stay dark unless Clerk + relay public config is present. Do not copy T3 keys into `.env` / `.env.local`.                                                                                                                                                         |
| Vetra Connect / relay       | Off until we have our own relay and hosted app.                                         | `hasCloudPublicConfig` requires a publishable key, JWT template, and HTTPS relay URL. Absent config hides connect UI.                                                                                                                                                                         |
| Hosted app URL              | Must not fall back to `app.t3.codes`.                                                   | [`packages/shared/src/productIdentity.ts`](../../packages/shared/src/productIdentity.ts) sets `PRODUCT_DEFAULT_HOSTED_APP_URL` to `https://app.vetra.invalid`.                                                                                                                                |
| Desktop auto-update         | On. The feed is this repository's releases.                                             | Only the Desktop Release workflow sets `VETRA_DESKTOP_UPDATE_REPOSITORY`, to this repository. The build never infers a feed, so any other build has none. `VETRA_DISABLE_AUTO_UPDATE=true` turns checks off at runtime.                                                                       |
| Product analytics (PostHog) | Off until we own a PostHog project. Do not ship the inherited T3 project key.           | `VETRA_TELEMETRY_ENABLED` defaults to false and `VETRA_POSTHOG_KEY` has no default; a blank key is treated as disabled, so opting in without your own project sends nothing. Upstream defaults the other way, so a merge touching `AnalyticsService` is a required review item every sync.    |
| Model manifest refresh      | Off until we host a manifest. Upstream fetches its own repository on `main`.            | `ModelManifest` reads its bundled `model-manifest.json` and only fetches when `VETRA_MODEL_MANIFEST_URL` is set; a blank URL skips the network entirely. Upstream hardcodes `raw.githubusercontent.com/pingdotgg/t3code`, so a merge touching `ModelManifest.ts` is a review item every sync. |
| OTLP / Grafana              | Optional, and only to endpoints we own.                                                 | Unset by default. See [observability](../operations/04_observability.md).                                                                                                                                                                                                                     |
| Release / relay-deploy CI   | Desktop installers and their update feed only, until we own every other publish target. | Upstream's workflows never land (see [Own](#own)). The manual Desktop Release workflow publishes installers and update files to this repository's releases and nothing else.                                                                                                                  |

Canonical disable-list for publishing is [Desktop releases](../operations/03_release.md).
Identity constants live in [`packages/shared/src/productIdentity.ts`](../../packages/shared/src/productIdentity.ts).
Optional cloud/update env vars are documented in [`.env.example`](../../.env.example); that file
must stay commented and must never contain T3 production identifiers.

## What the script does

```bash
scripts/sync-upstream.sh                 # default: upstream/main
scripts/sync-upstream.sh upstream/main   # or another fetched ref
```

It will:

1. Exit if the working tree is dirty. Commit or stash first.
2. `git fetch upstream --prune --no-tags`. Release tags belong to the fork and can share names with upstream releases.
3. `git merge --no-commit --no-ff <ref>` into the current branch. Merge conflicts do not abort the
   rest of the script (`|| true` after merge).
4. `git rm` the prune paths and globs above, including files upstream newly added inside them.
5. Reset the fork-owned Actions paths to `HEAD`, then list the upstream Actions changes it dropped.
6. Walk files this merge changed (`ACMR` vs `HEAD`). For text files that still contain `t3` / `T3`,
   apply the ordered `RENAMES` table in the script. The table holds product identity only:
   `t3.codes` domains are absent on purpose, and so are package names, import paths, and internal
   symbols.
7. Stage rewritten files that merged cleanly. Leave conflicted files unstaged: staging one would
   mark it resolved with conflict markers still inside.
8. Print remaining unmerged paths, then two greps: T3 identity that should have been renamed, and
   `@vetra-code/` names that escaped outside the published-package surface. Noisy hits in
   `.repos/`, lockfiles, and the script itself are excluded from both.

The merge commit message is already prepared. The script does **not** commit.

## What the script does not do

These are the recurring human (or follow-up) steps. Skipping them is how T3 identity and T3
backends leak back in.

- Resolve conflicts. Semantic choices stay with the reviewer.
- Rename identity that is not in `RENAMES`. A new upstream application id, URL scheme, cookie, or
  persisted key survives until someone adds a pair. An ordinary new `T3SomethingNew` symbol needs
  no pair: internal names are meant to stay upstream's.
- Rename **files**. The rewrite pass edits contents, not paths. This rarely matters now that the
  fork keeps upstream's paths — an incoming `T3ConnectUserProfilePage.tsx` lands where it belongs.
  It matters only for the few paths that carry identity, such as brand assets under `assets/`.
- Rewrite `t3.codes` / `t3.gg` URLs. Expected in comments, licenses, and tests that mention
  upstream. Not acceptable as a runtime default, Clerk host, relay, updater feed, or analytics
  destination.
- Rewrite generic `t3.` prefixes. A blanket `t3.` → `vetra.` pair would smash `t3.codes`. Persistence
  keys such as `t3.pullRequests.list` therefore survive until a specific `RENAMES` pair exists or
  you fix them by hand. Search `` `t3. `` / `"t3.` in code (not docs) after every sync.
- Renumber an incoming migration. This fork inserted `041_ProjectionAutomations`, so every upstream
  migration after it collides one number low (upstream's `055_OrchestrationV2` is our `056`). Take
  the incoming file, `git mv` it past our highest number, and shift the `toMigrationInclusive`
  boundaries in its test, and in any test that imports migrations by file name (the workflow tests
  do), by the same offset —
  the migration test asserts on the schema _before_ and _after_ its own migration, so a stale
  boundary fails with a missing table rather than a wrong number. Do not add fork migrations to
  upstream's ledger: fork-owned schema goes in the fork ledger, `VetraMigrations.ts` (see
  [divergent migration ids](./legacy-orchestration-migration.md#divergent-migration-ids)).
- Keep Automations on upstream's scheduled tasks. The Automations page is a second editor for
  `ScheduledTaskService`; the only fork backend is run tracking in
  [AutomationRuns](../../apps/server/src/automation/AutomationRuns.ts), which wraps
  `ThreadLaunchService` for the scheduler alone to hide each run and give it a stable thread id. If
  upstream changes how the scheduler launches threads (another service, a `threadId` it picks
  itself), runs stop being tracked and flood the sidebar — re-point the wrapper rather than patch
  `ScheduledTaskService`.
- Port upstream desktop packaging changes. The script lists the Actions changes it dropped. When
  upstream's `release-desktop.yml` gains a build step (a new native helper, cache, or system
  package), our `desktop-release.yml` usually needs the same step, or the next release fails.
- Keep telemetry defaults off. This fork defaults `VETRA_TELEMETRY_ENABLED` to false and ships no
  PostHog project key; upstream defaults to enabled with its own key, so a merge that touches
  `AnalyticsService` will try to restore both. Revert those hunks rather than re-deriving the policy,
  and let the "sends nothing" tests confirm it.
- Protect [`productIdentity.ts`](../../packages/shared/src/productIdentity.ts) as a concept. Upstream
  has no such file today; if it grows one, the merge will not know our constants are sacred.
- Run `pnpm install`, typecheck, or tests.
- Review lockfile, `package.json` workspace members, or root scripts that mention `mobile` /
  `marketing`.
- Touch binaries. The rename pass skips non-text files.
- Split a layer composition the merge pushed past 20 arguments. `Layer.mergeAll` and `pipe` stop
  at 20 overloads; past that TypeScript infers `any`, which spreads silently through the server's
  layer graph and surfaces far away as `any` in unrelated CLI files. Combining this fork's services
  with upstream's is what crosses that line, so a sync that adds layers to
  [`server.ts`](../../apps/server/src/server.ts) may need one split into nested groups.
- Re-point the fork's markdown extensions. Upstream's web renderer parses with its own
  [`wordsHast`](../../apps/web/src/markdown/wordsHast.ts) and takes a closed `MarkdownExtensions`
  set, not remark/rehype plugin lists. Fork behaviour that used to be a plugin — untrusted ticket
  and issue bodies (`localFileLinks`), plan comment anchors (`planSourcePositions`) — is an
  extension there now. Words positions only code blocks, links, list items and math, so plan
  comments anchor to those and not to prose.

- Re-point upstream tests that build fixtures from T3 identity. `RENAMES` rewrites the strings it
  knows, but a test that writes a fake CLI at `bin/t3`, a home at `~/.t3`, a port `3773`, or a
  branch `t3-abcd1234` keeps working against a name this fork does not use, and then fails far from
  the cause — a launcher "not found" becomes a download attempt against `releases.vetra.invalid`, a
  missing runtime becomes a 60s timeout. Point them at
  [`productIdentity.ts`](../../packages/shared/src/productIdentity.ts) rather than the fork's
  literals, so the next rename moves them too.
- Drop upstream tests for things this fork does not ship. The fork owns `.github/`, has no AUR
  packaging and no `triage` command, so tests that read an upstream workflow file or list every CLI
  command fail by construction. Prune the test with the feature, and keep the fork's own command
  list (`VETRA_CLI_COMMANDS`) in step with the CLI the fork actually builds.
- Re-check capability and settings lists the fork narrowed. A merge restores upstream's full
  `ExecutionEnvironmentDescriptor` capabilities and settings groups; two Settings nav groups with
  the same heading, or a capability the fork folded into tickets, come back silently.

If a miss is mechanical (same string, many files), extend `RENAMES` and re-run the leftover grep.
Do not hand-edit a hundred occurrences of a new pattern.

## Run a sync

Do this on `main`, with no unrelated local changes.

Before fetching, identify the branch and inspect the worktree:

```bash
git status --short --branch
git branch --show-current
```

The script refuses a dirty tree. Treat existing changes as user-owned until you know otherwise:
never discard them to make the sync run. Finish or commit known sync work separately; if the
changes are unrelated and their ownership is unclear, stop and ask before stashing them. A stash
is not part of the sync and must not be left behind silently.

1. **Read what is coming.**

   ```bash
   git fetch upstream --prune --no-tags
   git log --oneline HEAD..upstream/main
   MB=$(git merge-base HEAD upstream/main)
   git diff --name-only "$MB"..upstream/main
   git merge-base --is-ancestor upstream/main HEAD
   ```

   Use the merge-base two-dot range for the file list. `git diff HEAD..upstream/main` is every
   Vetra-only path plus incoming work (this fork's `re-making-plan/`, `packages/web3`,
   `sync-upstream.sh`, and so on look like upstream deletions). That is the wrong preview.

   Skim for mobile/marketing, Clerk/PostHog/updater, new public identifiers, and new `T3*`
   filenames. That preview is how you know which review items will matter.

   The final ancestry command exits successfully when the product branch already contains the
   fetched upstream ref. If it succeeds and the incoming log/file list are empty, there is nothing
   to merge: do not manufacture an empty merge commit. Run only the post-sync audit needed for the
   task.

2. **Run the script.**

   ```bash
   scripts/sync-upstream.sh
   ```

3. **Resolve conflicts.** Prefer Vetra identity and the disable-until-we-own-it policy over
   restoring T3 names or T3 backends. `git add` each resolved file. To abandon the whole attempt:

   ```bash
   git merge --abort
   ```

   Patterns that dominate a typical sync:

   - **Import-only.** The rest of the file already uses the new symbols. Take upstream's import
     block and retain any fork-only imports. Internal package imports stay `@t3tools/*`.
   - **Fork UI vs upstream UI.** Take the incoming behavior; keep Vetra copy and gates. Example:
     the draft hero. Upstream added a project picker that carries the typed prompt across a repo
     change (`carryComposerContent`). This fork also has a pending-project builder headline.
     Call hooks first, keep the pending-project early return, use the picker when a project is
     already selected, and pass any new props through `ChatView`.
   - **User docs vs bootstrap docs.** `docs/user/remote-access.md` in this fork is bootstrap-status
     (pairing from source, deferred Connect/hosted/SSH). Upstream's file is a shipped-product
     guide (`npx t3 serve`, `https://app.t3.codes`, mobile). Do not take the whole file. Keep our
     framing and extract only new behaviors that exist in our tree, still described as gated.
     Same call as the last sync's `t3-connect.md` drop.

4. **Prune new unwanted trees.** If upstream added an app or tree we also do not want, delete it
   and add the path to `PRUNE_PATHS` in the script so the next sync is mechanical.

5. **Rebrand leftovers.** Re-run the script's leftover grep, then search for destinations the grep
   does not cover:

   ```bash
   git grep -nIE 't3tools|t3code|T3 Code|T3CODE|T3_|T3[A-Z][a-z]' -- . \
     ':!.repos' ':!*lock*' ':!scripts/sync-upstream.sh' | grep -v 'pingdotgg/' | less

   git grep -nIE 't3\.codes|t3\.gg|T3CODE_|@t3tools' -- . ':!.repos' ':!*lock*'
   ```

   Also search paths and persistence keys the leftover grep does not cover:

   ```bash
   git ls-files | grep -iE 't3connect|T3Connect|^t3[^.]'
   git grep -nIE '`t3\.|"t3\.' -- . ':!.repos' ':!*lock*' ':!docs' ':!scripts/sync-upstream.sh'
   ```

   Acceptable leftovers: the upstream remote URL, copyright/license lines, historical comments,
   and tests that fixture an upstream host on purpose. Unacceptable: runtime product name, package
   scope, env vars, storage paths, URL schemes, application IDs, default hosted/relay/Clerk/PostHog
   /updater endpoints.

   Visible and persistence-bearing names must match
   [`productIdentity.ts`](../../packages/shared/src/productIdentity.ts). Do not add fallback aliases
   that could reconnect this runtime to T3 state (`T3_HOME`, `t3://`, `~/.t3`, and similar).

   **Case-fold fixtures.** Upstream tests often pair `t3code` with `T3Code` because they lower-case
   to the same slug. After rename they become `vetra-code` and `VetraCode` (`vetracode`), which do
   **not** collide. Worktree / repo-identity tests must keep the hyphen in both forms
   (`vetra-code` / `Vetra-Code`). URL-parser tests must expect `toLowerCase()` of the rewritten
   input, not a slug that went through a different `RENAMES` pair. When a test derives repository
   identity from a PR URL, keep the URL's repository path and any `repositoryCloneUrls` fixture key
   identical after rebranding. A mismatch bypasses the fake remote and can surface only as an
   opaque Git exit 128 while the test attempts a real clone.

6. **Enforce the disable policy.** After the merge, confirm all of the following still hold:

   - No T3 Clerk publishable key, JWT template, or OAuth client id in tracked files or `.env.local`.
   - `PRODUCT_DEFAULT_HOSTED_APP_URL` is still `https://app.vetra.invalid` (or a Vetra-owned URL
     once we have one). It must not be `https://app.t3.codes`.
   - Desktop updates still come only from this repository's releases:
     `VETRA_DESKTOP_UPDATE_REPOSITORY` is set only in our release workflow and never inferred from
     `GITHUB_REPOSITORY`, and the runtime opt-out is `VETRA_DISABLE_AUTO_UPDATE`.
   - Product analytics does not send to T3. This fork now holds both halves of that:
     `VETRA_TELEMETRY_ENABLED` defaults to false **and** `VETRA_POSTHOG_KEY` has no default, with a
     blank key treated as disabled. The inherited default key
     `phc_XOWci4oZP4VvLiEyrFqkFjP4CZn55mjYYBMREK5Wd6m` is T3's project; if a merge restores it or
     flips the flag back on, revert those hunks. The two "sends nothing" cases in
     [`AnalyticsService.test.ts`](../../apps/server/src/telemetry/AnalyticsService.test.ts) fail when
     either default regresses, so run them whenever a sync touches telemetry.
   - Cloud UI still requires explicit Vetra config; `.env.example` stays commented.

7. **Install and verify the scope you changed.**

   ```bash
   pnpm install
   ```

   Then run focused typecheck/tests for packages the merge touched. Do not run the repository-wide
   suite unless a human asked for it. If identity files changed, include the focused identity,
   pairing, telemetry, desktop-update, and public-config tests.

   Repository scripts use Vite Plus (`vp`). If `vp` is not installed globally but dependencies are
   present, invoke the repository-local binary rather than treating the tool as unavailable:

   ```bash
   pnpm exec vp test run path/to/focused.test.ts
   pnpm exec vp run --filter t3 typecheck
   ```

8. **Commit the merge.** The message is already staged from `git merge --no-commit`. Do not squash
   this into a product feature commit; keep it a merge commit so later syncs have a merge base.

9. **Prove the final state.** Record the exact refs in the handoff rather than saying only
   "up to date":

   ```bash
   git merge-base --is-ancestor upstream/main HEAD
   git rev-parse HEAD upstream/main
   git status --short --branch
   ```

   The ancestry check must exit zero, and the status may contain only the changes intentionally
   kept outside the merge. Then `git push` to `origin`.

## Identity map

The script's `RENAMES` table is ordered most-specific first. Keep it that way: later patterns are
substrings of earlier ones. Every pair is product identity — something a user reads, something
persisted, or something that would collide with an installed t3code (see the script for the live
list):

| Upstream                                               | Vetra                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| `T3 Code` / `T3-Code` / `T3 CODE`                      | `Vetra Code` / `Vetra-Code` / `VETRA CODE`                     |
| `T3 Connect` / `t3-connect/`                           | `Vetra Connect` / `vetra-connect/`                             |
| `T3 Chat` / `t3-chat`                                  | `Vetra Chat` / `vetra-chat`                                    |
| `npx t3 ` / `` `t3 `` / `<code>t3 `                    | `vetra ` / `` `vetra `` / `<code>vetra `                       |
| `npx t3@` / `` `t3` `` (the CLI, not the `t3` package) | `npx @vetra-code/server@` / `` `vetra` ``                      |
| `T3CODE_` / `T3_`                                      | `VETRA_`                                                       |
| `com.t3tools.*` / `/com/t3tools/`                      | `com.vetra.*` / `/com/vetra/`                                  |
| `T3SnapShot` / `snap-shot@t3.codes`                    | `VetraSnapShot` / `snap-shot@vetra.code`                       |
| `x-scheme-handler/t3code` / `t3code://`                | `x-scheme-handler/vetra` / `vetra://`                          |
| `t3code-dev:`                                          | `vetra-dev:`                                                   |
| `t3code.service` / `t3.json`                           | `vetra-code.service` / `vetra.json`                            |
| `t3_session` / `t3_code`                               | `vetra_session` / `vetra_code`                                 |
| `t3-code` (MCP server name, not `t3-codex`)            | `vetra-code`                                                   |
| `mcp add … t3 ` / `mcp login t3` (outside-agent setup) | `mcp add … vetra-code ` / `mcp login vetra-code`               |
| `T3 thread` / `T3-owned` / `T3 tool`                   | `Vetra Code thread` / `Vetra-owned` / `Vetra Code tool`        |
| `T3 server` / `T3 runtime` / `T3 turn`                 | `Vetra Code server` / `Vetra Code runtime` / `Vetra Code turn` |
| `"t3code.` / `"t3code:` / `` `t3code: ``               | `"vetra.` / `"vetra:` / `` `vetra: ``                          |
| `t3.pullRequests.`                                     | `vetra.pullRequests.`                                          |
| `t3-assistant-citation` (CSS highlight names)          | `vetra-assistant-citation`                                     |
| `.t3-capture-` / `t3-snap-shot-` / `t3-kde-bus-`       | `.vetra-capture-` / `vetra-snap-shot-` / `vetra-kde-bus-`      |
| `t3-kde-snap-shot` / `t3-hyprland-snap-shot`           | `vetra-kde-snap-shot` / `vetra-hyprland-snap-shot`             |
| `t3-test` (ACP test client name)                       | `vetra-test`                                                   |
| `t3code/moved/` (thread move branches)                 | `vetra/moved/`                                                 |
| `t3code/pr-` (pull request branches)                   | `vetra/pr-`                                                    |

Names that stay upstream's. Adding any of these to the table would undo the reason merges are
cheap, or, for wire names, stop T3's mobile app from pairing with a Vetra server:

| Kind                | Value                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| Workspace packages  | `@t3tools/*`, `t3` (server), `t3code-relay`, unscoped `effect-acp` and `effect-codex-app-server` |
| Lint plugin         | `oxlint-plugin-t3code`, rules `t3code/*`                                                         |
| Internal symbols    | `t3Home`, `T3ProjectFile*`, `RemoteT3Runner`, `T3Connect*` components, `T3Wordmark`, `allT3`     |
| Effect service keys | `t3/<path>` and `@t3tools/<package>/<path>`, enforced by the `deterministicKeys` diagnostic      |
| Scratch prefixes    | `t3code-*` and `t3-*` mkdtemp names, `t3env_*` test credentials                                  |
| Native crates       | `t3-resource-monitor`                                                                            |
| File paths          | every path upstream also ships, including `T3Wordmark.tsx` and `.agents/skills/test-t3-app`      |
| Mobile wire names   | `/.well-known/t3/environment`, `urn:t3:` token type, `t3-context:`/`t3-citation:`/`t3-thread://` |
| Relay wire names    | `x-t3-relay-*`, `t3-relay-*+jwt`, `t3-env:`, `t3_relay`, `t3-mobile`/`t3-web`, `t3-code-relay*`  |

Runtime constants that must not drift, even if a merge conflict "resolves" them back:

| Constant       | Value                                                |
| -------------- | ---------------------------------------------------- |
| Product name   | `Vetra Code`                                         |
| npm identity   | `@vetra-code/server`                                 |
| CLI            | `vetra`                                              |
| Home directory | `.vetra-code`                                        |
| Project file   | `vetra.json`                                         |
| Session cookie | `vetra_session`                                      |
| Ports          | production `4873`; dev server `14873`, web `6733`    |
| Desktop IDs    | `com.vetra.code`, `com.vetra.code.dev`               |
| Launch agent   | `com.vetra.code.service`                             |
| Protocols      | `vetra://`, `vetra-dev://`                           |
| Git refs       | `refs/vetra/**` (V1 and V2 checkpoints, pre-refresh) |
| Env prefix     | `VETRA_*` only. No `T3CODE_*` aliases.               |

## Conflict patterns that keep coming back

- **Deleted by us, modified by them.** Common for `apps/mobile` and `apps/marketing`. Keep the
  deletion unless we have explicitly decided to restore that surface.
- **Both edited identity strings.** Take the incoming behavior, keep the Vetra names. If the
  incoming hunk is a new `T3_*` constant, add `VETRA_*` in our tree and a `RENAMES` pair.
- **Lockfile vs deleted workspaces.** After prune, `pnpm install` must regenerate the lockfile so
  it does not reference `@t3tools/mobile` / marketing packages.
- **React Compiler lint rollout.** Upstream's all-web compiler lint override assumes every web
  file has completed its manual-memoization migration. Vetra-only features still use those hooks.
  Keep the existing lint policy until those features migrate separately; take the runtime
  refactors and lint rule implementation without expanding the sync into a fork-wide UI rewrite.
  Retain `react-effect-budget` and its budget file, and translate incoming
  `no-unreasoned-state-sync` suppressions to that rule so their reasons still apply.
  Keep the existing DOM-test exceptions until those tests migrate.
- **`@types/hast` split.** The MDX packages augment whichever `@types/hast` they resolve, so every
  `hast-util-*` / `mdast-util-*` / `rehype-*` / `react-markdown` package must resolve the same
  version as shiki, which `@pierre/diffs` highlights with. A regenerated lockfile can leave some on
  an older version, and `apps/web` then fails with `Root is not assignable to Nodes`. Point their
  `@types/hast` entries at the one version upstream's lockfile uses, drop the orphaned entry, and
  delete `apps/web/tsconfig.tsbuildinfo` before re-checking: a stale one keeps reporting the split.
- **Fork-only dependencies under upstream's install rules.** Upstream sets
  `strictPeerDependencies: true`, so a fork-only dependency with a peer mismatch (GraphiQL's
  plugins, extra Tiptap extensions) fails `pnpm install` instead of warning. Keep fork Tiptap
  packages on the same range as upstream's so one version resolves, and give a deliberate pin a
  `peerDependencyRules.allowedVersions` entry. Fork-only packages (`packages/web3`) follow
  upstream's typecheck command and devDependencies, not the catalog entries upstream removed.
- **Clean merge, wrong names.** If the script printed `rewrote N file(s)` but `git diff --cached`
  still shows `T3 Code`, the rewrite was not staged. That was a real bug once; the script now
  stages clean rewrites. If it happens again, stop and fix the script rather than committing.
- **Fork RPCs inside upstream's RPC files.** Upstream edits `rpc.ts`, `ws.ts`, and
  `runtimeLayer.ts` constantly, so keep ticket contracts in
  [`ticketRpc.ts`](../../packages/contracts/src/ticketRpc.ts) and handlers in
  [`ticketRpcLayer.ts`](../../apps/server/src/ticket/ticketRpcLayer.ts).
  [`TicketService.ts`](../../apps/server/src/ticket/TicketService.ts) implements the service, and
  [`Tickets.ts`](../../apps/server/src/ticket/Tickets.ts) assembles its layer. Upstream files carry
  small additive hooks: `rpc.ts` spreads the method names and merges the ticket RPC group onto
  `WsCoreRpcGroup`, `ws.ts` provides the ticket RPC layer, and `runtimeLayer.ts` provides
  `Tickets.layer`.
  Incoming RPCs stay in `WsCoreRpcGroup`. Powerhouse follows the same pattern
  ([`powerhouseRpc.ts`](../../packages/contracts/src/powerhouseRpc.ts)). This is also a type-check
  limit, not only conflict hygiene: `WsCoreRpcGroup.toLayer` in `ws.ts` sits near TypeScript's
  instantiation limit, and past it the checker reports TS2589 only with `--checkers 1`; the default
  parallel run instead degrades the WebSocket route's requirements to `any` (effect
  `anyUnknownInErrorContext` errors in `server.ts`). When that appears after a sync, move another
  fork feature's RPCs out of the core group rather than restructuring upstream's handlers.

## Abort and recovery

- Before commit: `git merge --abort`.
- After a bad merge commit that has not been pushed: do not `reset --hard` unless a human
  explicitly asked. Prefer a follow-up commit that restores identity and prune.
- Never rebase, squash, or force-push `main` across a sync merge; later syncs need it as their
  merge base. Never push to `upstream`.

## Related docs

- [Workspace layout](./workspace-layout.md)
- [Scripts](./scripts.md)
- [Desktop releases](../operations/03_release.md)
- [Safe first run](../../re-making-plan/03-safe-first-run.md) (why identity isolation exists)
- [Bootstrap progress](../../re-making-plan/08-bootstrap-progress.md)
