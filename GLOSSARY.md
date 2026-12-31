# Glossary

Domain terms as this repo uses them. Code names in backticks.

**Calendar day** (`CalendarDay`): one date on the calendar, with no time and no time zone. A note's day is the one written in it, so it is the same on every device.

**Item** (`CalendarItem`): one thing drawn on the calendar, derived from a note's frontmatter. Its `kind` is `event`, `recurrence` or `reminder`. It carries its own span (`dateStart`/`dateEnd`), never cut to what a view shows; the view range's layout clips it per row.

**Event**: an item built from a note's own dates (including an anniversary note in its origin year).

**Recurrence**: a copy of an anniversary note projected into a later year; carries `originYear`.

**Reminder**: a synthetic ghost item drawn from another note's remind property. Its `filePath` still points at the source note.

**Birthday**: an item tagged `linear-calendar/birthday`. Its recurrences show an age badge ("Turns N", from `describeItem`); its origin-year event does not.

**Anniversary**: a note flagged to repeat yearly. Yields an event in its origin year and recurrences after: one copy per year whose span touches what a view shows, so a note across New Year shows its tail in January as well as its next start in December.

**Event note**: a note with the gate tag that the plugin reads (scanner) and writes (`EventNotes`). Its frontmatter fields are `EventFields`.

**Gate tag**: the `#linear-calendar` tag that makes a note eligible to appear. `hasGateTag()` checks it.

**Category**: an item's first `linear-calendar/*` subtag, else `UNCATEGORIZED` (displayed "Other"). The key is persisted in view state as `hiddenCategories`; don't change it.

**Category chip**: a clickable pill showing a category's hue dot, name and item count (a narrow panel hides the name; the tooltip shows it); click hides or shows that category's bars. Owned by `CategoryChips`. Counts cover what the view range covers: the year view counts its year, a rolling strip its 30 days.

**Bar**: the rendered span of an item, split into one segment per row of the view range (per month, in the year view) and packed into lanes by the range's `layoutBars`.

**Drag session** (`DragSession`, `utils/dragSession.ts`): one press on a bar, from mousedown to mouseup, and every decision it makes: whether a body press is a click or a drag (4px on either axis; a handle press drags at once), which day the pointer is on, and what the release writes (nothing when the dates did not change). Refuses to start on a grid that measures no width. `DragHandler` is its DOM adapter.

**Daily note**: the note for one date, found and created by `obsidian-calendar-notes`; without that plugin there are none. Looked up only through `DailyNotes.get(day)`.

**View range** (`ViewRange`, `utils/viewRange.ts`): what one calendar shows. A plain value a host builds: a **year** (12 rows, one per month; carries the align mode), a **day window** or a **day list**. `resolveRange` answers every per-range question: its rows and the cells each holds, its `first` and `last` day (what the data source is asked for), its bar layout, and where a date sits (`locate`). Renderers ask it instead of branching on the kind.

**Day window**: a run of consecutive days (`DayWindow`: a start and a count) drawn as a single row, crossing months and years. A first of a month after the row's first column is labelled "M/1" (hidden in a narrow calendar within two days of today).

**Day list** (`DayList`, `view/DayList.ts`): the phone calendar's layout: one line per day, from the first of last month to the end of next year, opened on today. Going to a day outside that run draws the day's whole calendar year instead, until "Today" or a day only the normal run has. An item is named on its first day. One longer than a day also runs down the left as a stripe and is named again on today and at each month start. `PhoneCalendarView` hosts it.

**Edge strip** (`EdgeStrip`, `view/EdgeStrip.ts`): twelve months down the phone's right edge, each with its number, the items longer than a day as coloured marks, and a box over the days in view. It runs from the current month on, or over the day list's calendar year when the list is outside those months. A tap or an up-and-down drag travels, naming the day beside the finger; the months stay put until the drag ends.

**Full-screen year** (`openYearOverview`, `view/YearOverview.ts`): what tapping a month's name in the day list opens, on the day at the top of the list: twelve date-aligned rows with previous and next year, over a reading panel. Items longer than a day are bars, one-day items are ticks under them, and none is named there. A finger on the rows picks a day; the reading panel names every item on it, a tap on one opens its details panel, and "Go to day" takes the day list there. Opening a note closes the year; editing an item or creating a note from a reminder leaves it open, redrawn on the same day.

**Details panel**: what tapping an item opens on a touch device: its dates, tags, age and description, "Open note", and "Edit" for notes in the event folder. For a reminder, "Create note from reminder" and "Open source note". The tap itself never opens or creates a note.

**Day panel**: what tapping a day opens on a touch device: every item on that day that passes the category filter (those past the lane cap too), "Create event" on that day, and its daily note, opened or created. Both panels are `TapPanels`.

**Capture bar** (`CaptureBar`, `view/CaptureBar.ts`): the create and edit form on a phone: a bar on top of the keyboard with close, the title and Create/Save on one line, and a row of chips under it (date, category, icon, description, remind, repeat yearly). A chip shows its value once set, and swaps the keyboard for its field's **picker**; repeat yearly only toggles. A tap outside closes an open picker, else the bar when nothing was entered or changed; anything else takes the ×. Desktop and tablets use `CreateEventModal`. `openEventForm` chooses.

**Row** / **lane**: a row is one line of a view range (a month in the year view, the whole window in a strip, a day in a day list), indexed from 0; `DaySpan.row` names it. A lane is a bar's stacking position inside its row (`Placement.lane`), capped by the range. In a day list a lane is a stripe's place across the line, kept over all its days.

**Narrow calendar**: a year or strip too narrow for every day label. All days still fit; only days 1, 5, 10 … 30, today and a month change are labelled, and one-day bars are plain colour. The stylesheet decides (`--lc-narrow`), by the calendar's own width.

**Rolling strip** (`mountRollingStrip`): a 30-day day-window embed of the calendar, mounted by `obsidian-lhak-dashboard`, starting today and paged by 30 days. Implemented by `RollingStrip` (`view/RollingStrip.ts`), a sibling host to `LinearCalendarView` with its own resize policy (ADR-0001). Replaced the single-month month strip (68da6f5).
