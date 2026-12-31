import type { RawCalendarItem, ColumnMapping } from "../types";
import { parseDateString } from "./calendarDay";
import { coerceTags, flagValue, textValue } from "./frontmatterUtils";

export interface MappedDisplayFields {
	/** All linear-calendar/ subtags present, in frontmatter order. Excludes the bare gate tag. */
	tags: string[];
	icon: string | undefined;
	anniversary: boolean;
	description: string | undefined;
}

/**
 * Whether a note may appear on the calendar. Obsidian's metadataCache gives frontmatter tags
 * (`rawFmTags`) without a "#" and tags in the note's body (`inlineTags`) with one.
 */
export function hasGateTag(rawFmTags: unknown, inlineTags: string[]): boolean {
	const fmTags = coerceTags(rawFmTags);
	return (
		fmTags.some((t) => t === "linear-calendar" || t.startsWith("linear-calendar/")) ||
		inlineTags.some((t) => t === "#linear-calendar" || t.startsWith("#linear-calendar/"))
	);
}

/** Leaves the title out on purpose: callers need different fallbacks for a note without one, so don't fold it in here. */
export function extractDisplayFields(
	frontmatter: Record<string, unknown>,
	mapping: ColumnMapping,
): MappedDisplayFields {
	const tags = coerceTags(frontmatter.tags).filter((t) => t.startsWith("linear-calendar/"));

	const icon = mapping.iconProp ? textValue(frontmatter[mapping.iconProp]) : undefined;

	const anniversary = mapping.anniversaryProp ? flagValue(frontmatter[mapping.anniversaryProp]) ?? false : false;

	const description = (mapping.descriptionProp ? textValue(frontmatter[mapping.descriptionProp])?.trim() : undefined) || undefined;

	return { tags, icon, anniversary, description };
}

/** Null when the note lacks the gate tag (`hasGateTag`) or a start date that can be read. */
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

	const title = mapping.titleProp === "__filename__" ? basename : textValue(frontmatter[mapping.titleProp]) ?? basename;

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

/** The one-day ghost shown beside `item` on its note's reminder date; null when there is no date to read. It still points at that note. */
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
