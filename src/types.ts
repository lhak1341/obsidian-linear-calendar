import type { Hue } from "@lhak/style";
import type { FontRoleSettings } from "@lhak/style/obsidian-helpers/font-roles";
import type { CalendarDay } from "./utils/calendarDay";

export type AlignMode = "date" | "weekday";

export type DropCommitFn = (filePath: string, oldStart: CalendarDay, newStart: CalendarDay, newEnd: CalendarDay) => Promise<void>;

export interface CalendarItemBase {
	filePath: string;
	title: string;
	/** The item's own span, never cut to what a view shows (a recurrence's is its projected span); layouts clip it per row. */
	dateStart: CalendarDay;
	dateEnd: CalendarDay;
	color?: string;
	tags?: string[];
	icon?: string;
	description?: string;
}

/**
 * What a bar on the calendar is:
 * - `event`: a note's own dates (including an anniversary note in its origin year).
 * - `recurrence`: a copy of an anniversary note projected into a later year; `originYear` is the note's own dateStart year.
 * - `reminder`: a synthetic ghost rendered from another note's remindProp — filePath still points at that source note.
 */
export type CalendarItem = CalendarItemBase &
	({ kind: "event" | "reminder" } | { kind: "recurrence"; originYear: number });

/** What a note yields before `expandForSpan` decides per-year kind. `anniversary` = repeats yearly. */
export type RawCalendarItem = CalendarItemBase & { kind: "event" | "reminder"; anniversary?: boolean };

export interface ColumnMapping {
	titleProp: string; // "__filename__" = use note name, otherwise frontmatter key
	startDateProp: string;
	endDateProp: string;
	iconProp: string;
	anniversaryProp: string;
	descriptionProp: string;
	remindProp: string;
}

export type DailyNoteStyle = "tint" | "border-top";

/** A tag's colour: a @lhak/style contract hue, or `"grey"`, which the contract has no hue for (see `hueColour`). */
export type TagHue = Hue | "grey";

export interface PluginSettings extends FontRoleSettings {
	defaultMapping: ColumnMapping;
	/** By tag, only the hues that were chosen; any other tag takes an automatic one. */
	colorMap: Record<string, TagHue>;
	iconMap: Record<string, string>;
	alignMode: AlignMode;
	dailyNoteColor: string | null; // null = use accent
	dailyNoteStyle: DailyNoteStyle;
	newEventFolder: string;
	newEventDateFormat: string;
	newEventTemplate: string;
	japaneseWeekdayLabels: boolean;
}
