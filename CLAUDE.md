# obsidian-linear-calendar

Horizontal year-at-a-glance timeline rendered from note frontmatter. House conventions
(bun, script contract, ESLint, Obsidian API/CSS gotchas) live in the `obsidian-plugin-dev`
skill — only repo-specific facts below.

`main.ts`'s `mountRollingStrip` is called by `obsidian-lhak-dashboard` at runtime;
a signature change needs coordinating both repos. See `src/CLAUDE.md` for that contract and
other src-root-level gotchas (icons, settings, note creation).

`bun run check` = typecheck + lint + test, and is what `deploy`, CI (`ci.yml`, on push/PR)
and the release workflow all run. Lint carries `--max-warnings=0` because most
`obsidianmd`/`typescript-eslint` rules ship at warn severity and eslint exits 0 on warnings.

`bun run test` (vitest) covers the logic and, under happy-dom, what the calendar, the create/edit form
and the settings tab open, write or hide (see "View tests" in `src/view/CLAUDE.md`). Metadata-cache timing, real layout and real
input still need a live check in `test-vault/` (`docs/live-testing.md`). `obsidian eval` needs `vault=<name>` before the subcommand
(`obsidian vault=test-vault eval …`) and that vault's window open, or it reports `Command "eval" not found`:
run `open "obsidian://open?vault=test-vault"` first. `test-vault` holds no real notes, so prefer it for a check that writes.
`deploy` also writes to the real vault. To try a build in `test-vault` alone: `bun run build`, `cp main.js manifest.json styles.css test-vault/.obsidian/plugins/obsidian-linear-calendar/`, then `obsidian vault=test-vault plugin:reload id=lhak-linear-calendar`.

## @lhak/style

The look comes from `@lhak/style`, vendored at `vendor/lhak-style/` (committed, so a clone and the
release workflow build with no token). To update it, run `node scripts/vendor.mjs <this repo>` from
lhak-style-guide, then `bun install` here. Check the old `version` in `vendor/lhak-style/package.json` first: a re-vendor brings in every release since (1.1.0 → 1.3.0 also took 1.1.1–1.2.1's CSS fixes), so read those `CHANGELOG.md` entries. `styles.css` is generated from `styles.src.css` by the
build (second esbuild entry, `scripts/styles.mjs`) and gitignored; edit the source. `lint` runs
stylelint on it (the package's adoption check), and `src/styles.test.ts` pins the built sheet.
The full view's `contentEl` carries `lk-root`; a rolling strip reads its host's root and gets
the `lc-embedded` class, which keys the strip layout (it used to live in the dashboard). The
settings tab and modals sit outside every root, so their rules keep Obsidian's variables; the
exceptions are the settings tag chips and their editor popover, the tap panels (`Panel` in `view/TapPanels.ts`) and the capture bar (`view/CaptureBar.ts`), which carry `lk-root` themselves to read the hues.
A new colour must work in all 4 flavor × mode sets: text roles (`--lk-text-*`) flip lightness with the mode while hues stay
at L 0.55–0.81, and Capritarius neutrals are chroma 0 where Primary's are warm. Derive from a role with relative `oklch` (`--lc-grey`), never use one raw.

`GLOSSARY.md`, `docs/live-testing.md`, `docs/adr/` and every `src/**/CLAUDE.md` describe code. `src/docs.test.ts` fails on a backticked symbol or `.ts` path in the first two or a `src/**/CLAUDE.md` that the code no longer has (an external name goes on its allowlist). It proves a name exists, not that the sentence about it is true, and skips names with no inner capital (`settle` outlived its method). ADRs and prose are not checked. So grep all of these docs yourself when you:
- rename or delete a symbol (`mountMonthStrip` outlived its module by a release in 4 docs), or change its parameters, private ones too: a live-testing recipe calls `NowIndicator`'s `markToday(day)`;
- move a responsibility: search for the old owner's name next to the duty's verb, since that prose names no deleted symbol (`data/CLAUDE.md` kept "both hosts subscribe" after subscriptions moved into `CalendarRenderer`);
- add a caller or a surface: text naming the old one as the only one goes false. Search code comments and the settings tab's descriptions too (the body font row still said "Tooltip descriptions." after the capture bar used it).

Agent skills: issue tracker → `docs/agents/issue-tracker.md`; domain docs →
`docs/agents/domain.md`; architecture/AI-readiness reports save to this repo's `temp/`,
not the skill's OS-tmp default.
