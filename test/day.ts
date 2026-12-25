/**
 * A calendar day in a view test, written `"2026-03-01"`. The one place these tests decide what the
 * code passes around for a day, so changing that type changes this helper and no test.
 */
export function day(iso: string): Date {
	return new Date(`${iso}T00:00:00`);
}
