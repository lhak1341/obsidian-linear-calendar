import type { CalendarItem } from "../types";
import type { CalendarDay } from "../utils/calendarDay";

export interface DataSource {
	/**
	 * Items touching the calendar days `first`..`last` (inclusive), each
	 * with its own span, never cut to the requested one. Sorted by start, then path, then kind.
	 * Reads the current column mapping itself, so a changed mapping needs no invalidation.
	 */
	items(first: CalendarDay, last: CalendarDay): CalendarItem[];
	/**
	 * Calls `cb` (debounced, no arguments) after calendar items may have changed: a calendar
	 * note was edited, deleted, or renamed. Repaint by calling `items` again. Returns the unsubscribe.
	 */
	onChange(cb: () => void): () => void;
}
