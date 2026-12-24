# View layer

## Bar placement lives in `utils/barLayout.ts`

`BarRenderer` and `DragHandler` do no geometry. The view range's `layoutBars(items)` (a year's goes through `layoutBars(items, year, maxLanes)`) splits items into one segment per range row and packs each row into lanes; `BarRenderer` reads `placementsFor(row)` and hands the same `BarLayout` to `DragHandler.attach` (inside its `DragScene`), whose `previewMove` places drag ghosts in the first free lane under the same cap (a ghost with no free lane is not drawn, like a bar). `gridArea(span, lane, weekdayOffset)` is the only place the CSS-grid column/row strings are built. A *row* is always a range row (`DaySpan.row`, `RowRef.row`); a *lane* is a bar's stacking slot inside it. Items carry their own spans, never cut to the range; `splitByMonth` clips them to the year, comparing calendar days, not timestamps, so a time-of-day at the year's edge cannot empty a span.

## Bar/chip colors

- A tag's colour is a hue name (`colorMap`, `buildTagColorMap`). JS sets only `--lc-hue` inline,
  to `hueColour(hue)` = `var(--lk-<hue>)` (grey: `var(--lc-grey)`, defined on `.lk-root` in
  `styles.src.css`), on the bar, its drag ghosts, the chip dot and the
  tooltip dot; `styles.src.css` paints from it, so flavor and mode changes need no re-render.
  A bar's text colour is CSS too (relative `oklch`, black or white by the hue's lightness, cut at the APCA split, 0.73).
  `src/styles.test.ts` fails on any inline `style.backgroundColor`/`style.color` in `src/`.
- `--lk-<hue>` resolves only under `.lk-root`: the settings tab has none, so its hue dots and
  picker carry `lk-root` themselves.
- A rolling strip adds no `lk-root`: it reads its host's (DASH's view root). In a host without
  one, `var(--lk-<hue>)` is empty and bars and dots draw no colour.

## Sticky headers vs bars

- Sticky headers need `z-index` > 5 — bars sit at `z-index: 5`.

## Filling a cell with a dynamic background

- Put the class on the container itself, or use `position: absolute; inset: 0`.
  `width/height: 100%` on a `<span>` inside a flex column is unreliable.

## Tooltips in cross-plugin embeds

- `setTooltip` does not fire in cross-plugin embeds (`mountRollingStrip`). Use
  `Tooltip.showForChip()` instead — it works anywhere via direct listeners.

## Scoping shared CSS rules

- `@media`/`@container` rules on shared `.lc-*` classes must be scoped to
  `.linear-calendar-container`, or they bleed into dashboard embeds. An `@container` rule inside `.lc-month-row` measures that row (a container too), not the pane. One exception on purpose:
  the narrow-panel rule hiding `.lc-category-name` stays unscoped, so a narrow dashboard strip
  hides chip names too (user decision, lhak-style-adoption 06).
- Rules for dashboard embeds only go under `.lc-embedded`, the class `RollingStrip` adds to
  the host's container (and removes on `destroy`). The host styles only its own wrappers.

## Repaints: CalendarRenderer keeps itself fresh

- `CalendarRenderer` subscribes to items, daily notes and settings in its constructor and unsubscribes in `cleanup()`. `subscribeRepaints` (`calendarRepaints.ts`, tested) maps each to a scope: an item change repaints bars and chips only (day cells never read items), a daily-note change or settings save rebuilds fully. A host never subscribes.
- A host hands over a `CalendarHost`: a `config()` getter (range + row height) read on every full render, so a settings save picks up a new align mode; its `hiddenCategories` set; `afterRender` (full renders only: the view re-applies fonts there, the strip fires `onRangeChange`); day callbacks. It calls `render()` (no argument) after its own state changes.

## Category toggle re-render scope

- `CalendarRenderer` owns the toggle: it flips the host's `hiddenCategories` set in place and repaints bars only, in both hosts. `populateDayCell()` never receives `hiddenCategories`, so the day cell DOM is invariant under category filter changes; only bars and chips need rebuilding. The view's `setState` refills that same set in place, never replaces it.
- `CategoryChips`'s `lastSig` guards chip DOM rebuilds — include ALL visual chip properties (color, icon, etc.) in the sig or a change to that property will be silently skipped on re-render
## Tracking a CSS grid column with a positioned overlay

- Don't use `offsetLeft`/`offsetWidth` — values captured at render time go stale when CSS grid reflows on container resize
- Use `left: (colIdx / totalCols) * 100%` and `width: calc(100% / totalCols)` — right only while columns are equal: `1fr` never shrinks below its content, so day labels make them uneven in a narrow pane and below ~455px the grid overflows (#23)
- Set `position: relative` on the grid container parent

## Reading CSS-driven visibility in event handlers

- Use `getComputedStyle(el).display !== "none"` to check actual rendered state including `@container` query results — do not rely on class presence alone, since container queries toggle visibility without touching the DOM

## Drag: the session decides, DragHandler paints

`DragHandler` makes no decision: press → click or drag, pointer → day, release → write or not all belong to the `DragSession` (`utils/dragSession.ts`, tested). `DragHandler` measures the day width, feeds pointer offsets, turns on the dragging classes when `armed` flips, places the bar and ghosts from `previewMove`, and calls `onDropCommit` with what `release()` answers. A new drag rule goes in the session with a test, not in the handler.

## Verifying drag behavior live (the DOM side; ADR-0002)

- Simulate a real drag with `obsidian-cli dev:cdp method=Input.dispatchMouseEvent params='{"type":"mousePressed"|"mouseMoved"|"mouseReleased", "x":.., "y":.., "button":"left", "buttons":1}'` — a `mousePressed` then `mouseMoved` past the 4px threshold then `mouseReleased`, coordinates from the bar's `getBoundingClientRect()`. CDP input is real input: a press released under the threshold also fires `click`, which opens the bar's note (`openLinkText`), so afterwards check no tab was left on the throwaway note.
- Check `dev:errors` after release, and re-read the note's frontmatter to confirm the committed dates
- Activate the calendar leaf (`app.workspace.setActiveLeaf(leaf,{focus:true})`) and assert `.lc-days-grid` `clientWidth > 0` immediately before pressing — a hidden leaf (another session shares the app) measures `dayWidth` 0, and `startDragSession` then starts no drag, so the press does nothing (it used to write `Invalid date`)
- CDP mouse x clamps to `window.innerWidth`, so keep the drag within the window (a 1-day cross-month move works; a bar at the grid's left edge has no room to drag left, so press at ~80% of the bar's width and move one `dayWidth` left); send `mouseReleased` first if a prior run left the button down, or the next `mousePressed` is swallowed

## ResizeObserver — LinearCalendarView vs mountRollingStrip

- LinearCalendarView has no ResizeObserver: CSS grid `1fr` columns adapt to container resize natively — no JS re-render needed. Adding one causes a full 372-node rebuild on every panel resize.
- `RollingStrip` (`mountRollingStrip`) legitimately uses ResizeObserver because it renders a single one-row strip whose width is dynamically constrained by an external host view.

## Note-mutating callbacks

`onDropCommit`/`onReminderClick`/`onEditNote`/`canEditNote` come from `createInteractions()` (`calendarInteractions.ts`), which `CalendarRenderer` calls itself from its `CalendarDeps`; no host wires them. `BarRenderer` takes the whole `CalendarInteractions`; only `onDayDblClick`/`onDayContextMenu` are optional host extras (`CalendarHost`). None of them repaints on completion: the scanner's `onChange` brings every write to the calendar. `onReminderClick` resolves the promotion's result so `BarRenderer` can unmark a ghost whose promotion failed (see "Promoting a reminder twice" in `data/CLAUDE.md`). Add a new one there, not inline in a host; construction and resize policy stay per-host (ADR-0001).

## Testing mountRollingStrip for another date range without faking the date

`mountRollingStrip` always starts today, but its returned handle exposes `next()`/`prev()`/`today()`, which page by 30 days. Mount a throwaway instance via `eval` (append a scratch div, call `plugin.mountRollingStrip(containerEl, catsEl)`, keep the handle on `window`), then call `.next()`/`.prev()` to walk to any range for inspection — call `.destroy()` and remove the div when done. Avoids needing a real date in a short month to test short-month-specific rendering.

## Live-testing the view via `obsidian eval`

- After `plugin:reload` the leaf's `view` is a deferred placeholder (no `calendarRenderer`, `getState` or DOM) until `await leaf.loadIfDeferred()`; load it before any `view.*` access below.
- Vault has native menus on, so a context menu has no DOM to read: call the handler directly (`view.calendarRenderer.barRenderer.<fn>`, `view.calendarRenderer.callbacks.<fn>`) instead of dispatching `contextmenu`.
- The view restores its persisted `year` — set it first (`view.setState({...view.getState(), year}, {history:false})`) or DOM counts reflect whatever year was last open.
- Write tests against `lhakZettel` with throwaway notes (`zz` prefix, far-future year ≤ 2068 — its `YYMMDD` formats parse `99` as 1999, so 2099 fixtures are never found) and trash them in `finally`. Create them with `plugin.eventNotes.create(date, { title, openAfterCreate: false })` rather than driving the modal (it resolves `true`, not a path, and a drag renames the file by its date prefix: find the note by its frontmatter `title` each time); drive the modal only to test the modal. Assert deltas against a baseline, not totals: the year already holds real bars, and a promoted note with a remind date draws its own ghost.
- Walk settings-dependent cases (`alignMode`, …) without writing `data.json`: set `plugin.settings.<key>` in memory and repaint via `view.setState(...)`, never `saveSettings()`; restore both in `finally`. A no-change refactor is then checked by a before/after DOM fingerprint over year × align, plus a strip paged across New Year; the "before" counts only if the deployed `main.js` is byte-identical to a HEAD build (`bun run build`, then `cmp` it against the vault's `obsidian-linear-calendar/main.js`), else it fingerprints an older release.
- Assert what a change repainted, not how it looks: tag an existing day cell (`cell.dataset.mark`) and check it survives (bars-only repaint) or vanishes (full rebuild); count a strip's full repaints with an `onRangeChange` counter (bars-only repaints do not fire it); count either scope in any host by overriding `view.calendarRenderer.renderBars`/`render` on the instance (its own subscriptions call through `this`, so they hit the override) and `delete` both in `finally`; read tooltip text after `bar.dispatchEvent(new MouseEvent("mouseenter"))` (`Tooltip` listens in the capture phase on the grid, so a non-bubbling event at the bar reaches it).

## Day windows

`RenderConfig.range` is a `ViewRange` (`utils/viewRange.ts`, tested): a year or a day window. `resolveRange` is the one place that knows the difference. Renderers read what it answers: `rows` (each row's label, column count, weekday offset, cells and date-aligned padding columns: `GridRenderer` draws them), `first`/`last` (the days `CalendarRenderer` asks `DataSource.items` for; feeds bars and chip counts), `layoutBars` and `locate(date)` (row + 0-based column, or null: `NowIndicator` marks today with it, so it never asks which kind of range it has). A window's single row has 1-based window columns as `DaySpan` days, so `gridArea`, `BarRenderer` and `DragHandler` work unchanged and a drag has no ghosts. The data source answers any day span with each item's own span, so a window across New Year is one request: no per-year merge, no dedup. A new kind of range (a month, a week) is a third variant of `ViewRange`, not a branch in a renderer.
