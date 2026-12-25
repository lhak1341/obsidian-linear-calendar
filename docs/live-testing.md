# Live testing in Obsidian

What unit tests cannot reach: metadata-cache timing, real layout and real input. What a click, a drag or a repaint does is pinned under happy-dom ("View tests" in `src/view/CLAUDE.md`), so do a real drag here only when `DragHandler` or the grid's CSS changes. Vault setup and the build-and-reload steps are in the root `CLAUDE.md`. `src/docs.test.ts` checks the code names here.

## Live-testing the view via `obsidian eval`

- After `plugin:reload` the leaf's `view` is a deferred placeholder (no `calendarRenderer`, `getState` or DOM) until `await leaf.loadIfDeferred()`; load it before any `view.*` access below.
- Vault has native menus on, so a context menu has no DOM to read: call the handler directly (`view.calendarRenderer.barRenderer.<fn>`, `view.calendarRenderer.callbacks.<fn>`) instead of dispatching `contextmenu`.
- The view restores its persisted `year` — set it first (`view.setState({...view.getState(), year}, {history:false})`) or DOM counts reflect whatever year was last open.
- Write tests in `test-vault` with throwaway notes (`zz` prefix, far-future year; in `lhakZettel` ≤ 2068 — its `YYMMDD` formats parse `99` as 1999, so 2099 fixtures are never found) and trash them in `finally`. Create them with `plugin.eventNotes.create(day, { title, openAfterCreate: false })` (a day number, see "Checking widths") rather than driving the modal (it resolves `true`, not a path, and a drag renames the file by its date prefix: find the note by its frontmatter `title` each time); drive the modal only to test the modal. Assert deltas against a baseline, not totals: the year already holds real bars, and a promoted note with a remind date draws its own ghost.
- Walk settings-dependent cases (`alignMode`, …) without writing `data.json`: set `plugin.settings.<key>` in memory and repaint via `view.setState(...)`, never `saveSettings()`; restore both in `finally`. A no-change refactor is then checked by a before/after DOM fingerprint over year × align, plus a strip paged across New Year; take the "before" from a real HEAD build, not whatever is deployed: `git archive HEAD | tar -x -C <scratch>`, symlink `node_modules` into it, build there, copy its `main.js` and `styles.css` into `test-vault`. Run both builds back to back: while the window is hidden `requestAnimationFrame` does not fire, so `NowIndicator` draws no today marks and an older "before" differs with no code change.
- Assert what a change repainted, not how it looks: tag an existing day cell (`cell.dataset.mark`) and check it survives (bars-only repaint) or vanishes (full rebuild); count a strip's full repaints with an `onRangeChange` counter (bars-only repaints do not fire it); count either scope in any host by overriding `view.calendarRenderer.renderBars`/`render` on the instance (its own subscriptions call through `this`, so they hit the override) and `delete` both in `finally`; read tooltip text after `bar.dispatchEvent(new MouseEvent("mouseenter"))` (`Tooltip` listens in the capture phase on the grid, so a non-bubbling event at the bar reaches it).
- To test the edit form, open it on any note with `view.calendarRenderer.callbacks.onEditNote(path)` (the menu's event-folder check does not apply). Set a field with `el.value = …` plus a bubbling `input` event, click a switch's `.checkbox-container`, then click Save and wait about 1 s before reading the note. To test a value the form can't show, write the frontmatter yourself with `app.vault.create`; `eventNotes.create` only writes readable ones.

## Checking widths

- Sweep `contentEl.style.width` and compare `scrollWidth` with `clientWidth` on `contentEl` as well as the grid: the toolbar's chips overflowed there while the grid was clean. Park the mouse first, since an open tooltip counts as overflow.
- Repeat at root sizes 16, 19 and 22 (`document.documentElement.style.setProperty("font-size", "19px", "important")`, restored in `finally`). `test-vault` runs at 16px and `lhakZettel` at 19px, so a check at one size misses what the user sees.
- To put today on any date, call `view.calendarRenderer.nowIndicator.clearMarks()` then `.markToday(day)`; the next render resets it. A day is a number, days since 1970-01-01: `Date.UTC(2026, 2, 5) / 864e5` (0-based month).

## Verifying drag behavior live (the DOM side; ADR-0002)

- Simulate a real drag with `obsidian-cli dev:cdp method=Input.dispatchMouseEvent params='{"type":"mousePressed"|"mouseMoved"|"mouseReleased", "x":.., "y":.., "button":"left", "buttons":1}'` — a `mousePressed` then `mouseMoved` past the 4px threshold then `mouseReleased`, coordinates from the bar's `getBoundingClientRect()`. CDP input is real input: a press released under the threshold also fires `click`, which opens the bar's note (`openLinkText`), so afterwards check no tab was left on the throwaway note.
- Before every press, a tap included, check that `document.elementFromPoint(x, y)` is the target, and stop if it isn't. Input that misses fails silently: a form left open swallows it, and a day-list line above or below the fold has coordinates outside the window. After closing a panel, wait until no `.modal-container` is left; a fixed 0.4 s was too short.
- Give every `obsidian` command a timeout: one `mouseReleased` landed, printed `{}` and never exited, holding the script for its full 10 minutes. Check the app before sending the event again, since the input may already have arrived.
- Check `dev:errors` after release, and re-read the note's frontmatter to confirm the committed dates
- Activate the calendar leaf (`app.workspace.setActiveLeaf(leaf,{focus:true})`) and assert `.lc-days-grid` `clientWidth > 0` immediately before pressing — a hidden leaf (another session shares the app) measures `dayWidth` 0, and `startDragSession` then starts no drag, so the press does nothing
- CDP mouse x clamps to `window.innerWidth`, so keep the drag within the window (a 1-day cross-month move works; a bar at the grid's left edge has no room to drag left, so press at ~80% of the bar's width and move one `dayWidth` left); send `mouseReleased` first if a prior run left the button down, or the next `mousePressed` is swallowed

## Testing mountRollingStrip for another date range without faking the date

`mountRollingStrip` always starts today, but its returned handle exposes `next()`/`prev()`/`today()`, which page by 30 days. Mount a throwaway instance via `eval` (append a scratch div, call `plugin.mountRollingStrip(containerEl, catsEl)`, keep the handle on `window`), then call `.next()`/`.prev()` to walk to any range for inspection — call `.destroy()` and remove the div when done. Avoids needing a real date in a short month to test short-month-specific rendering.

## The phone and tablet layouts, in emulation

- Size the window first (`require("electron").remote.getCurrentWindow().setSize(402, 874)`, 1100 x 850 for a tablet; lower the minimum size before it), then `obsidian vault=test-vault dev:mobile on`. It reloads the vault, and which layout you get is decided at that load, so reload after resizing. Afterwards `dev:mobile off` and put the window's old bounds back.
- For a crowded list without writing notes, override `view.deps.source.items` in memory and call `view.list.render()`; a reload undoes it.
- Emulation has no on-screen keyboard, touch or sidebar swipes, and draws a scrollbar a phone does not: those need the real phone.
