# View layer

Live checks (real layout and input, strips, narrow widths, before/after fingerprints): `docs/live-testing.md`.

## View tests

- They run under happy-dom (`// @vitest-environment happy-dom` on line 1) and go through `CalendarRenderer` (`CalendarRenderer.test.ts`; a gesture the host owns, like a day double-click, through `LinearCalendarView`; the phone and tablet, through their views in `PhoneCalendarView.test.ts`, which sets the stub's `Platform`): real renderers and layout over fake items, daily notes and event notes. The modal's are in `CreateEventModal.test.ts`, the capture bar's in `CaptureBar.test.ts`, the settings tab's in `settings.test.ts`.
- Pin what opens, writes or hides the wrong thing when it breaks, for new UI too. Not class names, colours, tooltip position or whole-DOM snapshots; find a form field by its label.
- Write a day as `day("2026-03-01")` (`test/day.ts`), never `new Date(…)` or arithmetic on what `day()` returns, so a change of day type changes one helper. The fake clock is an instant, not a day: set it with `new Date("2026-06-15T12:00:00")`.
- happy-dom lays nothing out, so a test of a decision made from layout supplies the numbers: the grid's `clientWidth` for a drag, line heights for which day a scroll leaves on top (`PhoneCalendarView.test.ts`). "It needs layout" is no reason to leave such a decision to a live check: that is how the anchoring bug below got past the first tests.
- happy-dom frees a closed view only after a real turn of the event loop, which fake timers never give. A file of tests that each draw a day list needs one in `afterEach`, after `vi.useRealTimers()` (see `PhoneCalendarView.test.ts`): without it, memory climbed about 70 MB a test until the worker crashed, though each test passed alone.
- Shared fakes and finders are in `test/calendarWorld.ts`. A missing DOM helper goes in `test/obsidian-dom.ts`, a missing Obsidian class in `test/obsidian-stub.ts`.
- Still live: metadata-cache timing, bar positions, container queries, sticky headers, tooltip placement, a strip in the dashboard and its resize, touch, native menus, and a real mouse drag when `DragHandler` or the grid's CSS changes.

## Bar placement lives in `utils/barLayout.ts`

`BarRenderer` and `DragHandler` do no geometry. The view range's `layoutBars(items)` (a year's goes through `layoutBars(items, year, maxLanes)`) splits items into one segment per range row and packs each row into lanes; `BarRenderer` reads `placementsFor(row)` and hands the same `BarLayout` to `DragHandler.attach` (inside its `DragScene`), whose `previewMove` places drag ghosts in the first free lane under the same cap (a ghost with no free lane is not drawn, like a bar). `gridArea(span, lane, weekdayOffset)` is the only place the CSS-grid column/row strings are built. A *row* is always a range row (`DaySpan.row`, `RowRef.row`); a *lane* is a bar's stacking slot inside it. Items carry their own spans, never cut to the range; `splitByMonth` clips them to the year.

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
  `.linear-calendar-container`, or they bleed into dashboard embeds. An `@container` rule inside `.lc-month-row` measures that row (a container too), not the pane. Exceptions on purpose: the narrow-calendar and weekday-stacking rules, which a strip follows too (below), and
  the narrow-panel rule hiding `.lc-category-name` stays unscoped, so a narrow dashboard strip
  hides chip names too (user decision, lhak-style-adoption 06).
- Rules for dashboard embeds only go under `.lc-embedded`, the class `RollingStrip` adds to
  the host's container (and removes on `destroy`). The host styles only its own wrappers.

## Touch devices: a day list on phones, tap panels everywhere

- On `Platform.isPhone`, `main.ts` registers `PhoneCalendarView` (hosting a `DayList`) in `LinearCalendarView`'s place, under the same view type; it carries the saved `year` and `rowHeight` through untouched.
- `DayList` lines grow with their items, so any change redraws the whole list and holds the top line in place. Measure "top" from below the pinned month label: at the container's own top the line is still hidden behind it, and anchoring there moved today off screen. Past midnight the list follows today only if today was the top line.
- `DayList` draws one run at a time: the normal one, or a calendar year once `goToDay` leaves it (`yearShown`), and only `goToToday` (or a day the year lacks and the normal run has) goes back. `EdgeStrip` and the full-screen year (`openYearOverview`) read items through `DayList.slice`, never the data source: it applies the filter, and seeds the hues with the normal run's categories so a tag keeps its hue in every year.
- Whatever covers the list (the full-screen year, a panel) must close before a note opens, or the note opens unseen under it. If it stays open through a change instead, it must redraw: `PhoneCalendarView` redraws an open year in `afterRender`, since the year never subscribes.
- The edge strip never subscribes or measures the list: `afterRender` marks it stale and `onMove` tells it the days in view, which is when it redraws. Its months are a `window` range (`edgeStripWindow`) turned on its side, columns read as percentages down, and are frozen during a drag. Obsidian's sidebar swipe skips it by `data-ignore-swipe`.
- Settled with the user from mocks and then a real phone, so don't undo in passing: no names on the full-screen year's rows (text that small was a distraction; the reading panel names them); only items longer than a day as its bars and as the edge strip's marks (one-day items hid the year's shape); a 42px strip (30px was too thin); month numbers faint, like a watermark. The reading panel keeps one height, or the rows would move under the finger.
- A full-screen modal covers the status bar: pad it with `--safe-area-inset-top` and move `.modal-header-button` down too (`.lc-year`).
- A tab opened in the background has no size and cannot scroll, so `DayList` remembers that today is pending and `onResize` finishes it.
- A tablet gets the desktop layout. `CalendarRenderer` makes `TapPanels` when `Platform.isMobile`, and a tap (`onDayTap`, `onItemTap`) replaces every other gesture. Obsidian sends a long press as `contextmenu`, so that is swallowed.
- `TapPanels` takes hues from the calendar that opens it (`hueOf`): automatic hues depend on every item the calendar covers, so one day's items would colour them differently.
- Phone elements use only `lc-list-*`, `lc-phone-*`, `lc-panel-*`, `lc-strip-*`, `lc-year-*` and `lc-capture-*` classes: the narrow `@media`/`@container` rules on the shared desktop classes would hide or shrink them.

## The capture bar

- `CaptureBar` is the form's phone surface; its pickers are in `capturePickers.ts`. It hangs off the body with `bottom: var(--keyboard-height)`, the placement checked on a real iPhone (#19), and is no Obsidian `Modal`, which closes on any tap outside. With the keyboard down it must clear Obsidian's navigation buttons (`--navbar-height`): on a real phone they show over any z-index (see `docs/live-testing.md`).
- iOS raises the keyboard only for a focus made inside the tap, so the title is focused in `open()` and the description as its picker is drawn, never in a timeout. Call `openEventForm` straight from the tap too.
- A press on a button must not blur the field (`mousedown` is prevented on the card): the keyboard would drop, the bar move, and the tap miss. The title and chips are built once and updated in place for the same reason.
- What the form can't show (`unreadableMessage`) is listed under the chips, not in a picker, where a save could pass it unseen.
- The category picker offers every calendar tag in the vault (`readVaultNames`, read once, when first needed) and in the settings: the day list's run misses a category last used in spring.
- Every phone hue comes from `phoneHues`: the normal run's categories first, then the caller's. An automatic hue depends on the order of everything passed in, so compute a surface's hues once and share them: recomputing per picker, or from one month's items, changed a category's colour while the form was open.

## Repaints: CalendarRenderer keeps itself fresh

- `CalendarRenderer` subscribes to items, daily notes and settings in its constructor and unsubscribes in `cleanup()`. `subscribeRepaints` (`calendarRepaints.ts`, tested) maps each to a scope: an item change repaints bars and chips only (day cells never read items), a daily-note change or settings save rebuilds fully. A host never subscribes.
- A host hands over a `CalendarHost`: a `config()` getter (range + row height) read on every full render, so a settings save picks up a new align mode; its `hiddenCategories` set; `afterRender` (full renders only: the view re-applies fonts there, the strip fires `onRangeChange`); day callbacks. It calls `render()` (no argument) after its own state changes.
- Every host checks for midnight once a minute. The strip and a day list left on today move with the date. A year view keeps its year, which is saved with the tab (user decision): only `NowIndicator`'s mark moves. Run such a check even while today is off screen, or a calendar already showing next year never marks 1 January.

## Category toggle re-render scope

- `CalendarRenderer` owns the toggle: it flips the host's `hiddenCategories` set in place and repaints bars only, in both hosts. (On a phone `DayList.toggle` does the flip and redraws the list.) `populateDayCell()` never receives `hiddenCategories`, so the day cell DOM is invariant under category filter changes; only bars and chips need rebuilding. The view's `setState` refills that same set in place, never replaces it.
- `CategoryChips`'s `lastSig` guards chip DOM rebuilds — include ALL visual chip properties (color, icon, etc.) in the sig or a change to that property will be silently skipped on re-render
## Tracking a CSS grid column with a positioned overlay

- Don't use `offsetLeft`/`offsetWidth` — values captured at render time go stale when CSS grid reflows on container resize
- Use `left: (colIdx / totalCols) * 100%` and `width: calc(100% / totalCols)` — right only while columns are equal: `1fr` never shrinks below its content, so just above the narrow point (below) day labels make them uneven; a narrow calendar's columns are equal again (`--lc-col-min: 0px`)
- Set `position: relative` on the grid container parent

## Narrow calendars: every day fits, some labels drop out

- One switch, in `styles.src.css`: `@container` on `.lc-month-row` sets `--lc-narrow: 1` on `.lc-days-grid`, and `@container style(--lc-narrow: 1)` holds every rule below for both hosts. The point is `128px + 18.5rem` for a year and `98px + 18.5rem` for a strip (no month column, 30 days), just above where stacked labels stop fitting. Labels are rem, so it must move with Obsidian's text size (19px root in `lhakZettel`, 16px in `test-vault`): never write it in px alone. The weekday-stacking point above it (`208px + 32rem`) is the same kind.
- Labels: `RangeCell.tick` days only (1, 5, 10 … 30), no weekday. Collisions are sibling selectors, not JS, because `NowIndicator` re-marks today without a render: today's circle hides labels within two days, then a strip's "M/1" does, except today's circle. A label in the first or last column grows inward, or the pane would scroll.
- One-day bars (`isOneDay`, by the slice in the row; `DragHandler` keeps the class current during a drag) are plain colour with no handles, so any press on a draggable one moves it. Longer bars are unchanged. By the slice on purpose (user decision, #23): two handles would cover a one-day slice, and an accidental resize rewrites a date in the note. So two cases have no handle on screen when narrow: a two-day event across a month end, and a strip showing only an event's first or last day.
- `Tooltip` shows a hovered day's date only when it reads `--lc-narrow` on the cell.

## Reading CSS-driven visibility in event handlers

- Use `getComputedStyle(el).display !== "none"` to check actual rendered state including `@container` query results — do not rely on class presence alone, since container queries toggle visibility without touching the DOM

## Drag: the session decides, DragHandler paints

`DragHandler` makes no decision: press → click or drag, pointer → day, release → write or not all belong to the `DragSession` (`utils/dragSession.ts`, tested). `DragHandler` measures the day width, feeds pointer offsets, turns on the dragging classes when `armed` flips, places the bar and ghosts from `previewMove`, and calls `onDropCommit` with what `release()` answers. A new drag rule goes in the session with a test, not in the handler.

## ResizeObserver — LinearCalendarView vs mountRollingStrip

- LinearCalendarView has no ResizeObserver: CSS grid `1fr` columns adapt to container resize natively — no JS re-render needed. Adding one causes a full 372-node rebuild on every panel resize.
- `RollingStrip` (`mountRollingStrip`) legitimately uses ResizeObserver because it renders a single one-row strip whose width is dynamically constrained by an external host view.

## Note-mutating callbacks

`onDropCommit`/`onReminderClick`/`onEditNote`/`canEditNote` come from `createInteractions()` (`calendarInteractions.ts`), which `CalendarRenderer` and `TapPanels` each call from their `CalendarDeps`; no host wires them. `BarRenderer` takes the whole `CalendarInteractions`; only `onDayDblClick`/`onDayContextMenu` are optional host extras (`CalendarHost`). None of them repaints on completion: the scanner's `onChange` brings every write to the calendar. `onReminderClick` resolves the promotion's result so `BarRenderer` can unmark a ghost whose promotion failed (see "Promoting a reminder twice" in `data/CLAUDE.md`). Add a new one there, not inline in a host; construction and resize policy stay per-host (ADR-0001).

## Day windows

`RenderConfig.range` is a `ViewRange` (`utils/viewRange.ts`, tested): a year, a day window or a day list. `resolveRange` is the one place that knows the difference. Renderers read what it answers: `rows` (each row's label, column count, weekday offset, cells and date-aligned padding columns: `GridRenderer` draws them), `first`/`last` (the days `CalendarRenderer` asks `DataSource.items` for; feeds bars and chip counts), `layoutBars` and `locate(date)` (row + 0-based column, or null: `NowIndicator` marks today with it, so it never asks which kind of range it has). A window's single row has 1-based window columns as `DaySpan` days, so `gridArea`, `BarRenderer` and `DragHandler` work unchanged and a drag has no ghosts. The data source answers any day span with each item's own span, so a window across New Year is one request: no per-year merge, no dedup. A day list has one single-cell row per day, and its `layoutBars` gives stripes: only items longer than a day, each in one lane over all its rows. A new kind of range (a month, a week) is another variant of `ViewRange`, not a branch in a renderer.
