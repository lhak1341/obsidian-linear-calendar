# src root (main.ts, settings.ts, EventNotes.ts, icon files)

## Public API — coordinated with obsidian-lhak-dashboard

- `mountRollingStrip(container, categoriesEl, onRangeChange?)` (returns `RollingStripHandle`:
  `next`/`prev`/`today`/`destroy`) on `LinearCalendarPlugin` is called at runtime by
  `obsidian-lhak-dashboard`. Changing its signature requires coordinating both repos.
- `mountRollingStrip` is a one-line `new RollingStrip(...)`; the strip itself lives in `view/RollingStrip.ts` (a class implementing `RollingStripHandle`). `onRangeChange` fires after every full render (mount, paging, midnight, resize, a daily-note or settings change), not only on navigation; not after an item change or a category toggle, which repaint bars only and cannot move the window. The dashboard uses it only for a range label (`CalendarPanel.ts`). It passes local-midnight `Date`s, converted from `CalendarDay` in `RollingStrip` at the last moment (pinned in `view/CalendarRenderer.test.ts`).
- Types used only internally by it (e.g. `RenderConfig`) are **not** part of the
  coordinated surface.
- `getCalendarData(year)` is for the settings tab, not public. It returns `{ items, colorMap }`: every item touching `year`, each with its own span (not cut to the year), so a note across New Year can appear twice (its tail and that year's copy).
- The dashboard never sees an item, so `CalendarItem`'s
  field shape (e.g. `kind`/`originYear`) is free to reshape without cross-repo
  coordination.
- `mountRollingStrip`'s `alignMode` is hardcoded to `"date"` regardless of
  `settings.alignMode`. Intentional for the one-row embed context — don't fold it
  into a settings-accessor refactor.
- No gate pins the signature (a type-pin test here can only restate the declaration, so
  it would go stale in lockstep with a rename rather than catching it). The real check is a
  typecheck in `obsidian-lhak-dashboard` against this repo — deferred until the two repos
  share a build. Class has fired zero times so far; count it here when it does.

## Icons

- Icon ids are stored bare everywhere (`iconMap`, frontmatter `icon:`) — strip the
  `lucide-` prefix when displaying or writing them.
- The plugin ships no icon drawings, only Lucide's search words (`lucide-static/tags.json`,
  imported by the build). Which icons exist is whatever the running Obsidian has, so a Lucide
  icon it lacks (e.g. `mosque` in 1.16.2) is not drawn until Obsidian updates its set.
- Every dynamic `setIcon(el, name)` call goes through `resolveLucideIconId(...names)`
  (`lucide-icons.ts`, tested) first: the id of the first name Obsidian can draw, or null, and on
  null the caller draws nothing. A bar passes the note's icon, then its tag's, so an unknown
  note icon falls back to the tag's and then to none. The saved value is never changed.
- `Menu`/`MenuItem.setIcon` (context menus, command palette) take Obsidian's built-in icon
  ids directly and skip `resolveLucideIconId`, which is only for user-configured icon values
  (`iconMap`/frontmatter). This exemption is why the rule stays
  prose: a lint rule banning bare `setIcon` would have to tell user-configured values apart
  from literal built-in ids, which is the reasoning, not the rule. Ruled out unless the
  `Menu` path disappears.
- The icon picker is `@lhak/style`'s shared `IconSuggest` (shared with obsidian-health), wired
  in `IconField.ts` with `names: lucideIconNames` (Obsidian's Lucide icons only; other plugins'
  stay hidden) and `tags: getLucideIconTags`. Its ranking puts name matches first, then tag
  matches, so "chem" surfaces flask-conical/atom. A few icons Obsidian spells differently from
  Lucide (`grid-2x-2`) have no tags and are found by name only. It writes bare names, as `iconMap` already stores them. Its
  popover rows (`lk-icon-suggest-*`) are styled in `styles.src.css`; the package ships no CSS for them.

## Settings modal

- The tab is declared, not drawn: `getSettingDefinitions()` returns five groups (Tag hues, Appearance, Daily notes, New event, Frontmatter properties, ordered by use), so Obsidian renders the rows and its settings search finds them; `display()` is never called (hence the manifest's minimum app version, 1.13.0). `control` rows read and write through `settingControls.ts` (tested): `readControl`/`writeControl` route each key, throw on an unknown one, and turn `barLabel` into `defaultMapping.titleProp`; `setControlValue` saves through `saveSettings`. A row with live feedback or its own widgets is a `render` row that saves itself: the tag chips, the highlight colour (`null` follows the accent, which a colour control cannot hold), the date format (its preview updates in place; never `update()` from a keystroke, the rebuilt input comes back empty) and the property fields (a `text` control takes no suggester, so each is `addText` + `ListSuggest`; `writeProperty` stores the row's fallback when emptied). Rebuilds go through `rebuild()`, which keeps the scroll position.
- Tag hues is a chip per tag (`utils/tagChips.ts`, tested: this year's categories, then tags with only settings), drawn inside one `render` row whose aliases list the configured tags, so search finds the row by a tag name. A chip opens a `TagPopover` (body-mounted, `lk-root`, closes on Escape, an outside press except inside a `.suggestion-container`, or the row's cleanup on rebuild, and blurs its focused field first so the icon field's `change` commit still fires). Auto deletes the `colorMap` entry and keeps the icon; Remove (both maps) shows only for a tag no note uses (`readVaultNames`, one metadata-cache pass, run lazily by the first row that needs it so the search indexing at load never scans; it also feeds the property suggester). Tests cover `tagChips`, `settingControls` and that every declared control has a key `readControl` accepts (`settings.test.ts`); verify the popover, the suggesters and settings search live.

- Chaining multiple controls onto one `Setting` (e.g. a mode dropdown + number + unit on
  one row) needs a scoped `.setting-item-control > * { width: auto !important }`
  override — the modal's default per-field `width: 100%` makes siblings fight for the
  same full-row width otherwise. See `.lc-remind-setting` in `styles.src.css`.

- Saved data loads through `loadSettingsFrom(plugin)` → `settingsFromSaved` (`savedSettings.ts`,
  tested): defaults filled, keys that are not settings dropped, nested maps copied, font keys read by `@lhak/style`'s
  `parseFontRoleSettings` (the old `"plugin"` font choice reads as `"default"`). The font rows
  are the shared `fontRoleDefinitions`.
- `colorMap` stores `TagHue`s: the 8 contract hue names or `"grey"`. A saved hex value reads
  through `tagHueFromSaved` (`utils/colorUtils.ts`): grey below OKLab chroma 0.03, else
  `nearestHue` (from `@lhak/style`, which knows no grey). An unmappable value is dropped, and
  `loadSettingsFrom` saves once when that changed anything; a hue name maps to itself, so
  later loads save nothing. The settings hue picker offers the 8 hues plus grey (`TAG_HUES`,
  `constants.ts`); automatic assignment uses only the 8 (`HUE_ORDER`). Grey is not a contract
  hue: `--lc-grey` is the theme's `--lk-text-muted` with its lightness fixed at 0.65, in line
  with the hues. Text roles flip lightness with the mode and hues do not, so text-muted itself
  would be darker than every hue in light mode and brighter than most in dark. The neutral's own
  chroma and hue are kept, so the grey is neutral in Capritarius and warm in Primary. The daily-note highlight colour is still a free hex.
- `settings.ts` mutates `plugin.settings` in place, then `saveSettings()` saves and calls `SettingsChanges.notify()`. `CalendarRenderer` (and the phone's `DayList`) subscribes via `onChange` and repaints fully, so a host does not (see "Repaints" in `view/CLAUDE.md`; the mapping is pinned by `view/calendarRepaints.test.ts`). Everything reads settings through a `getSettings` getter, never a captured object. The wiring itself (constructor subscribes, `cleanup()` unsubscribes, which repaint keeps the day cells) is pinned by `view/CalendarRenderer.test.ts`.

## Daily notes

- `DailyNotes` (`DailyNotes.ts`) is the only code that talks to `obsidian-calendar-notes`, which finds and creates every daily note (its `src/api.ts` is the contract). Hosts call `get(day)`, `canCreate()` and `create(day)` with a `CalendarDay`. The plugin owns one instance (built in `onload`) and passes it to the view and every rolling strip.
- Without calendar-notes there are no daily notes: nothing is marked and no host offers to create one. There is no fallback to Obsidian's core Daily notes, on purpose: a second way to create a note skipped the template's rollover.
- calendar-notes can load later, be reloaded or be turned off, so its `api` is looked up on every call and never stored. Its `calendar-notes:changed` workspace event covers notes, settings and the `api` coming or going; `onChange` passes it on debounced (300ms).
- `create` resolving null means calendar-notes has already told the user, so show nothing more.

## Note creation

- `eventFields.ts` holds `EventFields` and its two mirror images: `applyFields` writes them into frontmatter, `readEventFields` reads `{ date, fields }` back. `title` comes back undefined when the note has none — callers choose the fallback (filename, prefix-stripped filename, blank). They differ on purpose, so don't fold them into one shared read: `promoteReminder` strips the date prefix so the new note, named `{date} {title}`, doesn't get two prefixes; the edit form shows the raw basename because the title cannot be edited in filename mode and nothing is written back. `tag` is the first `linear-calendar/*` subtag; a bare-gate-tag note has none, which `create` writes back as the bare tag.
- `eventForm.ts` is the form side of that codec: `buildEventFields` (form state → `EventFields`, with the end-before-start check and relative/exact reminder maths) and `formStateFromFields` (the reverse, for edit prefill). It has two surfaces, each holding widgets and one `EventFormState`: `CreateEventModal` and, on a phone, `CaptureBar` (see "The capture bar" in `view/CLAUDE.md`). Open either through `openEventForm` (`openEventForm.ts`), never directly. `eventFormNote.ts` is what both do with the note (`openFormState` reads it, `submitForm` writes it); put validation, date and reminder rules in `eventForm.ts`, not in a surface. A new form field goes in both, and in the full note in `CreateEventModal.test.ts` and `view/CaptureBar.test.ts`: `EventNotes.update` clears what the form omits, and the test only notices losing a field its note has.
- A save must not lose what the form can't show. A reader that accepts one type (`=== true`, text only) turns anything else into blank, and `update` then clears or overwrites it. So a field either reads the value (`textValue` takes a number as text) or keeps it and says so: `readUnreadableValues` → `unreadableMessage` → `applyFields`. `flagValue` takes the text "true" and "yes" as an anniversary; any other value is kept until the switch is moved (`moveAnniversarySwitch`), since the switch opens off either way. An unreadable reminder opens switched on with an empty date; on without a usable date keeps it, off removes it (`remindOn: null`). `move` keeps an unreadable end unless the new span is several days. `unreadableMessage` states what `buildEventFields` will do, so change them together.
- `EventNotes` (`EventNotes.ts`) is the only writer of event-note frontmatter:
  `create`/`update`/`move`/`promoteReminder`. `create()` takes `CreateOptions` (=
  `EventFields` + a **required** `openAfterCreate`); `update()` takes plain `EventFields`
  and never opens anything. `create` merges (omitted field untouched, a template may have
  set it); `update` replaces (omitted field cleared, a value that can't be read aside). Every verb resolves only after the
  metadata cache reflects the write or 2s pass, never throws, and resolves `false` after a log + Notice.
  Omitting `openAfterCreate` is a type error, so nothing to remember — the default-`true`
  that silently auto-opened notes for internal callers (bit twice: e915cfc, f6e9234) no
  longer exists.
