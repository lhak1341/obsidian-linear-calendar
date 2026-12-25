import type { RawCalendarItem, ColumnMapping } from "../types";
import { parseDateString } from "./calendarDay";
import { coerceTags } from "./frontmatterUtils";

export interface MappedDisplayFields {
	/** All linear-calendar/ subtags present, in frontmatter order. Excludes the bare gate tag. */
	tags: string[];
	icon: string | undefined;
	anniversary: boolean;
	description: string | undefined;
}

/**
 * Whether a note is gated into the calendar: tagged #linear-calendar (or a subtag) either
 * in frontmatter (`rawFmTags`, no "#" prefix) or inline in the note body (`inlineTags`, "#"
 * prefix required — that's how Obsidian's metadataCache reports inline tags).
 */
export function hasGateTag(rawFmTags: unknown, inlineTags: string[]): boolean {
	const fmTags = coerceTags(rawFmTags);
	return (
		fmTags.some((t) => t === "linear-calendar" || t.startsWith("linear-calendar/")) ||
		inlineTags.some((t) => t === "#linear-calendar" || t.startsWith("#linear-calendar/"))
	);
}

/**
 * Reads the display fields off a note's frontmatter via ColumnMapping, for mapFrontmatterToItem
 * and `readEventFields` (eventFields.ts, which the event-note flows use). Returns raw
 * matches only — title resolution (the "__filename__" sentinel + its basename fallback)
 * is intentionally caller-specific; don't fold it in here.
 */
export function extractDisplayFields(
	frontmatter: Record<string, unknown>,
	mapping: ColumnMapping,
): MappedDisplayFields {
	const tags = coerceTags(frontmatter.tags).filter((t) => t.startsWith("linear-calendar/"));

	const iconRaw = frontmatter[mapping.iconProp];
	const icon =
		mapping.iconProp && typeof iconRaw === "string"
			? iconRaw
			: undefined;

	const anniversary =
		mapping.anniversaryProp ? frontmatter[mapping.anniversaryProp] === true : false;

	const descRaw = mapping.descriptionProp ? frontmatter[mapping.descriptionProp] : undefined;
	const description = typeof descRaw === "string" && descRaw.trim() ? descRaw.trim() : undefined;

	return { tags, icon, anniversary, description };
}

/**
 * Maps a note's frontmatter into a CalendarItem, or null if the note isn't a
 * calendar entry. Gate: only notes tagged #linear-calendar (or a subtag) are
 * mapped — frontmatter.tags carries no "#" prefix, inlineTags does.
 */
export function mapFrontmatterToItem(
	frontmatter: Record<string, unknown> | undefined,
	inlineTags: string[],
	filePath: string,
	basename: string,
	mapping: ColumnMapping,
): RawCalendarItem | null {
	if (!frontmatter) return null;
	if (!hasGateTag(frontmatter.tags, inlineTags)) return null;

	const startRaw = frontmatter[mapping.startDateProp];
	if (startRaw === undefined) return null;

	const dateStart = parseDateString(startRaw);
	if (dateStart === null) return null;

	const endRaw = frontmatter[mapping.endDateProp];
	const parsedEnd = endRaw !== undefined ? parseDateString(endRaw) : null;
	// An end before the start is bad data; treat it as a single-day item rather than drawing a bar in the wrong months.
	const dateEnd = parsedEnd !== null && parsedEnd >= dateStart ? parsedEnd : dateStart;

	const titleRaw = frontmatter[mapping.titleProp];
	const title =
		mapping.titleProp === "__filename__"
			? basename
			: typeof titleRaw === "string"
				? titleRaw
				: basename;

	const { tags: fmTags, icon, anniversary, description } = extractDisplayFields(frontmatter, mapping);
	// Notes gated by an inline #linear-calendar/x tag still need a category.
	const inlineSubtags = inlineTags
		.filter((t) => t.startsWith("#linear-calendar/"))
		.map((t) => t.slice(1));
	const tags = [...new Set([...fmTags, ...inlineSubtags])];

	return {
		kind: "event",
		filePath,
		title,
		dateStart,
		dateEnd,
		tags,
		icon,
		anniversary: anniversary || undefined,
		description,
	};
}

/**
 * Derives a synthetic ghost item from a real item's note when that note also
 * carries a remindProp date — e.g. a note dated today can additionally ghost
 * itself onto a future date as a reminder. Returns null when remindProp is
 * unset or unparseable. The ghost has no independent existence: it shares the
 * source note's filePath, title, tags, and icon, just a different single-day
 * dateStart/dateEnd and kind "reminder".
 */
export function deriveReminderItem(
	item: RawCalendarItem,
	frontmatter: Record<string, unknown>,
	mapping: ColumnMapping,
): RawCalendarItem | null {
	if (!mapping.remindProp) return null;

	const remindRaw = frontmatter[mapping.remindProp];
	if (remindRaw === undefined) return null;

	const remindOn = parseDateString(remindRaw);
	if (remindOn === null) return null;

	return {
		...item,
		dateStart: remindOn,
		dateEnd: remindOn,
		anniversary: undefined,
		kind: "reminder",
	};
}
