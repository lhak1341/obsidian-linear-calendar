import type { ColumnMapping } from "./types";
import { parseDateString, formatISODate, type CalendarDay } from "./utils/calendarDay";
import { extractDisplayFields } from "./utils/frontmatterMapper";
import { coerceTags, resolveCalendarTags } from "./utils/frontmatterUtils";

export type Frontmatter = Record<string, unknown>;

/** The user-editable fields of an event note. */
export interface EventFields {
	title?: string;
	/** Full subtag, e.g. "linear-calendar/work". Omit for the bare "linear-calendar" gate tag. */
	tag?: string;
	anniversary?: boolean;
	icon?: string;
	dateEnd?: CalendarDay;
	description?: string;
	/**
	 * Day the note's reminder ghost appears on; written to the mapping's `remindProp`. Null means
	 * "no reminder": a replace then removes even a value that can't be read, which an omitted one keeps.
	 */
	remindOn?: CalendarDay | null;
}

/** What a note holds, as text, where an end or reminder date should be but can't be read. */
export interface UnreadableDates {
	dateEnd?: string;
	remindOn?: string;
}

/** Whether a frontmatter value is there but is no date the plugin can read. Empty counts as not there. */
export function isUnreadableDate(value: unknown): boolean {
	if (value === undefined || value === null) return false;
	if (typeof value === "string" && !value.trim()) return false;
	return parseDateString(value) === null;
}

/**
 * Writes `fields` into `fm` through the column mapping. `merge` (create) leaves omitted
 * fields as they were, since a template may already have set them; `replace` (update)
 * clears them, since the caller submits the note's full state. An end or reminder date that
 * can't be read is the exception: the caller never saw it, so omitting it keeps it.
 */
export function applyFields(fm: Frontmatter, mapping: ColumnMapping, date: CalendarDay, fields: EventFields, mode: "merge" | "replace"): void {
	const set = (prop: string, value: string | undefined): void => {
		if (!prop) return;
		if (value) fm[prop] = value;
		else if (mode === "replace") delete fm[prop];
	};
	const setDate = (prop: string, day: CalendarDay | null | undefined): void => {
		if (day === undefined && isUnreadableDate(fm[prop])) return;
		set(prop, day === undefined || day === null ? undefined : formatISODate(day));
	};

	fm[mapping.startDateProp] = formatISODate(date);
	setDate(mapping.endDateProp, fields.dateEnd);
	if (mapping.titleProp !== "__filename__") set(mapping.titleProp, fields.title?.trim());
	set(mapping.iconProp, fields.icon?.trim());
	set(mapping.descriptionProp, fields.description?.trim());
	setDate(mapping.remindProp, fields.remindOn);
	if (mapping.anniversaryProp && (fields.anniversary || mode === "replace")) {
		fm[mapping.anniversaryProp] = !!fields.anniversary;
	}

	const resolved = resolveCalendarTags(fm.tags, fields.tag);
	if (mode === "merge") {
		fm.tags = resolved;
		return;
	}
	// The modal edits one category; keep any further calendar subtags the note carries.
	const extraSubtags = coerceTags(fm.tags)
		.filter((t) => t.startsWith("linear-calendar/"))
		.slice(1);
	fm.tags = [...resolved, ...extraSubtags.filter((t) => !resolved.includes(t))];
}

/**
 * The inverse of `applyFields`: a note's start date (null if absent or unparseable) and its
 * `EventFields`, read through the column mapping. `title` is the raw frontmatter value, or
 * undefined when it is not a string (always so for `titleProp` `"__filename__"`, which is no
 * frontmatter key) — the caller picks its own fallback (a filename, a date-prefix-stripped
 * filename, or blank).
 * `tag` is the first `linear-calendar/*` subtag; a note with only the bare gate tag has none.
 */
export function readEventFields(fm: Frontmatter, mapping: ColumnMapping): { date: CalendarDay | null; fields: EventFields } {
	const { tags, icon, anniversary, description } = extractDisplayFields(fm, mapping);
	const titleRaw = fm[mapping.titleProp];
	const dateEnd = mapping.endDateProp ? parseDateString(fm[mapping.endDateProp]) : null;
	const remindOn = mapping.remindProp ? parseDateString(fm[mapping.remindProp]) : null;
	return {
		date: parseDateString(fm[mapping.startDateProp]),
		fields: {
			title: typeof titleRaw === "string" ? titleRaw : undefined,
			tag: tags[0],
			anniversary,
			icon,
			dateEnd: dateEnd ?? undefined,
			description,
			remindOn: remindOn ?? undefined,
		},
	};
}

/** The end and reminder dates `readEventFields` leaves out because they can't be read, for the edit form to show. */
export function readUnreadableDates(fm: Frontmatter, mapping: ColumnMapping): UnreadableDates {
	const read = (prop: string): string | undefined => {
		const value = prop ? fm[prop] : undefined;
		if (!isUnreadableDate(value)) return undefined;
		return typeof value === "string" ? value : JSON.stringify(value);
	};
	return { dateEnd: read(mapping.endDateProp), remindOn: read(mapping.remindProp) };
}
