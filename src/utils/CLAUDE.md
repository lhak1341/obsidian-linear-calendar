# Utils

## A day is a `CalendarDay`

- `calendarDay.ts` owns the type (a branded day count) and every conversion: `parseDateString` (frontmatter and form input), `formatISODate`, `today`, `toLocalDate` (for moment's formats and the dashboard). Lint bans `new Date` elsewhere in `src/`, tests aside.
- 1970-01-01 is day 0, which is falsy: test for a missing day with `=== null` or `=== undefined`, never `if (day)`. Neither the compiler nor lint catches it; tests pin the code that reads notes and the form.
- Adding a plain number gives a `number`, not a day: use `addDays`, which also drops a fraction.

## Moment

- Always `import { moment } from 'obsidian'` — never `window.moment` (risks version mismatch)
  (stays prose — ruled out as a lint rule: zero occurrences and zero commits fixing one, so
  the class has never fired here. Add a `no-restricted-properties` rule the first time it does.)

## Testing

- Write a day as `day("2026-03-01")` (`test/day.ts`).
- A time-zone or DST bug cannot show in a zone without clock changes (this machine's, and CI's UTC). Set one with `vi.stubEnv("TZ", "America/New_York")` and assert it took effect before testing (`calendarDay.test.ts`, `calendarItems.test.ts`).
- `bunx vitest run --coverage` works (`@vitest/coverage-v8` is installed; `test/**` is excluded).
- Files importing `obsidian` **are** testable: `vitest.config.ts` aliases `obsidian` to `test/obsidian-stub.ts`, a runtime shim for the types-only npm package. Add a symbol to the stub when a file under test starts importing one — a missing export surfaces as an ordinary undefined-binding failure, not the old whole-file "Failed to resolve entry for package obsidian".
- `src/utils/frontmatterUtils.test.ts` is the worked example: fake `App` with `vault.getAbstractFileByPath` + `fileManager.processFrontMatter`/`renameFile`, real `TFile`/`TFolder` from the stub so `instanceof` holds.

## Prototyping with this code

- Inside Obsidian: build a second plugin into `test-vault/.obsidian/plugins/` whose entry (in the gitignored `temp/`) imports `src/` directly, and take the shared collaborators from the running plugin (`app.plugins.plugins["lhak-linear-calendar"].calendarDeps()`, private only to TypeScript). It then needs no change under `src/`, and gets the real stylesheet and settings.
- In a browser: bundle the real layout, category and colour code instead of rewriting it: esbuild with `alias: { obsidian: <repo>/test/obsidian-stub.ts }`. The page must supply Obsidian's theme variables (`--background-primary`, `--color-blue`, …) on or above `.lk-root`, or every `--lk-` role is empty. Icons come from `node_modules/lucide-static/icons/*.svg`; the stub's `setIcon` and `getIcon` give no drawing. Bundle `test/obsidian-dom.ts` first for Obsidian's DOM helpers.

- Drive a prototype with real pointer events at screen coordinates (CDP `Input.dispatchMouseEvent`), not `el.click()` or screenshots alone: only they catch a control that moves between press and release. With a mouse, pressing a button blurs the focused field, so a layout that follows the keyboard shifts and the click is lost; `preventDefault()` on `mousedown` keeps focus.

## Frontmatter tag format (API gotcha)

- `frontmatter.tags` — no `#` prefix: `"linear-calendar/work"`
- `cache.tags[].tag` — has `#` prefix: `"#linear-calendar/work"`

`hasGateTag()` (`frontmatterMapper.ts`) checks both when gating on the `#linear-calendar` tag — called by `mapFrontmatterToItem` and `FrontmatterScanner`'s change listener. `FrontmatterScanner.processFile` just extracts raw tags off `metadataCache` and passes them through, no interpretation.

## Reuse existing frontmatter/date helpers

This codebase has repeatedly reinvented logic already in `src/utils/` — grep here before hand-rolling new note-field read/write logic: `frontmatterMapper.ts` = the scanner's read-side (`extractDisplayFields` for tags/icon/anniversary/description, `hasGateTag`), `frontmatterUtils.ts` = what a raw value means (`textValue`, `flagValue`) and tag coercion and resolution (`coerceTags`, `resolveCalendarTags`), `eventNotePath.ts` = event-note naming (`freePath` picks the first unused filename); an event note's fields are written and read back by `applyFields`/`readEventFields` in `../eventFields.ts` (use those, not hand-rolled frontmatter reads, in event flows), `calendarDay.ts` = everything about a day (above).

## Daily note plugin priority

When reading daily note folder/format settings, check in order:
1. `obsidian-calendar-notes` (personal plugin) — `app.plugins.getPlugin("obsidian-calendar-notes")?.settings?.daily?.enabled` — exposes legacy compat shape via `addLegacySettingsCompat()`
2. Built-in core plugin — `app.internalPlugins.getPluginById("daily-notes")?.instance?.options`
