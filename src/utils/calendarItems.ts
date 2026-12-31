import type { CalendarItem, RawCalendarItem } from "../types";
import { formatDateRange, projectAnniversaryDates, yearOf, type CalendarDay } from "./calendarDay";
import { formatTagLabel } from "./tagUtils";

/**
 * Turns the notes' raw items into the items touching the calendar days `first`..`last`
 * (inclusive), each with its own span, never cut to the requested one.
 * An anniversary note yields one copy per year whose copy touches the span: its origin year
 * as an `event`, later years as `recurrence`s with `originYear`. So a note across New
 * Year shows its tail in January as well as its next start in December. Reminder ghosts and
 * plain events pass through when they touch the span.
 */
export function expandForSpan(rawItems: RawCalendarItem[], first: CalendarDay, last: CalendarDay): CalendarItem[] {
	const touches = (start: CalendarDay, end: CalendarDay) => end >= first && start <= last;
	const items: CalendarItem[] = [];

	for (const raw of rawItems) {
		const { anniversary, ...base } = raw;
		if (raw.kind !== "event" || anniversary !== true) {
			if (touches(raw.dateStart, raw.dateEnd)) items.push(base);
			continue;
		}

		const originYear = yearOf(raw.dateStart);
		// A copy started up to the note's own year spread earlier can still reach `first`; one more
		// year covers a span over a leap day, whose copies end a date later in other years. Copies that miss the span are dropped below.
		const spread = yearOf(raw.dateEnd) - originYear + 1;
		for (let year = Math.max(originYear, yearOf(first) - spread); year <= yearOf(last); year++) {
			if (year === originYear) {
				if (touches(raw.dateStart, raw.dateEnd)) items.push(base);
				continue;
			}
			const { dateStart, dateEnd } = projectAnniversaryDates(raw.dateStart, raw.dateEnd, year);
			if (touches(dateStart, dateEnd)) items.push({ ...base, dateStart, dateEnd, kind: "recurrence", originYear });
		}
	}

	return items;
}

/** Years elapsed since the note's own date, for a projected `recurrence`; undefined for other kinds. */
export function ageOn(item: CalendarItem): number | undefined {
	return item.kind === "recurrence" ? yearOf(item.dateStart) - item.originYear : undefined;
}

/** Tag of the notes whose recurrences show their age ("Turns N"). */
const BIRTHDAY_TAG = "linear-calendar/birthday";

/** What the tooltip and the details panel say about an item, as text; they only paint it. */
export interface ItemDescription {
	title: string;
	/** The item's own span (whatever a view shows of it), one date or `start → end`. */
	dates: string;
	tagLabels: string[];
	/** "Turns N" for a birthday recurrence; undefined otherwise (including a birthday in its origin year). */
	ageLabel?: string;
	description?: string;
}

export function describeItem(item: CalendarItem): ItemDescription {
	const age = ageOn(item);
	return {
		title: item.title,
		dates: formatDateRange(item.dateStart, item.dateEnd),
		tagLabels: (item.tags ?? []).map(formatTagLabel),
		ageLabel: age !== undefined && item.tags?.includes(BIRTHDAY_TAG) ? `Turns ${age}` : undefined,
		description: item.description,
	};
}
