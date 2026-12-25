import type { CalendarDay } from "../src/utils/calendarDay";

/**
 * A calendar day in a test, written `"2026-03-01"`. The one place tests decide what the code passes
 * around for a day, so changing that type changes this helper and no test. Counts the days itself
 * instead of calling the code under test.
 */
export function day(iso: string): CalendarDay {
	const days = Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
	if (!Number.isInteger(days)) throw new Error(`not a day: ${iso}`);
	return days as CalendarDay;
}
