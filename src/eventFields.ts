import type { ColumnMapping } from "./types";
import { parseDateString, formatISODate, type CalendarDay } from "./utils/calendarDay";
import { extractDisplayFields } from "./utils/frontmatterMapper";
import { coerceTags, flagValue, resolveCalendarTags, textValue } from "./utils/frontmatterUtils";

export type Frontmatter = Record<string, unknown>;

/** The user-editable fields of an event note. */
export interface EventFields {
	title?: string;
	/** Full subtag, e.g. "linear-calendar/work". Omit for the bare "linear-calendar" gate tag. */
	tag?: string;
	/** Omitted means no, except that a replace then keeps a value that can't be read. */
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

/** What a note holds, spelled out, in the fields the form can't show: text that isn't text, a date or an anniversary that can't be read. */
export interface UnreadableValues {
	title?: string;
	icon?: string;
	description?: string;
	anniversary?: string;
	dateEnd?: string;
	remindOn?: string;
}

function isEmpty(value: unknown): boolean {
	return value === undefined || value === null || (typeof value === "string" && !value.trim());
}

/** Whether a frontmatter value is there but is no date the plugin can read. Empty counts as not there. */
export function isUnreadableDate(value: unknown): boolean {
	return !isEmpty(value) && parseDateString(value) === null;
}

function isUnreadableFlag(value: unknown): boolean {
	return !isEmpty(value) && flagValue(value) === undefined;
}

/** Whether a frontmatter value is there but is neither text nor a number (a list, a checkbox, …). */
function isUnreadableText(value: unknown): boolean {
	return !isEmpty(value) && textValue(value) === undefined;
}

/**
 * Writes `fields` into `fm` through the column mapping. `merge` (create) leaves omitted
 * fields as they were, since a template may already have set them; `replace` (update)
 * clears them, since the caller submits the note's full state. A value that can't be
 * read (`UnreadableValues`) is the exception: the caller never saw it, so omitting it keeps it.
 */
export function applyFields(fm: Frontmatter, mapping: ColumnMapping, date: CalendarDay, fields: EventFields, mode: "merge" | "replace"): void {
	const set = (prop: string, value: string | undefined): void => {
		if (!prop) return;
		if (value) fm[prop] = value;
		else if (mode === "replace") delete fm[prop];
	};
	const setText = (prop: string, text: string | undefined): void => {
		const value = text?.trim();
		if (!value && isUnreadableText(fm[prop])) return;
		set(prop, value);
	};
	const setDate = (prop: string, day: CalendarDay | null | undefined): void => {
		if (day === undefined && isUnreadableDate(fm[prop])) return;
		set(prop, day === undefined || day === null ? undefined : formatISODate(day));
	};

	fm[mapping.startDateProp] = formatISODate(date);
	setDate(mapping.endDateProp, fields.dateEnd);
	if (mapping.titleProp !== "__filename__") setText(mapping.titleProp, fields.title);
	setText(mapping.iconProp, fields.icon);
	setText(mapping.descriptionProp, fields.description);
	setDate(mapping.remindProp, fields.remindOn);
	const keepAnniversary = fields.anniversary === undefined && isUnreadableFlag(fm[mapping.anniversaryProp]);
	if (mapping.anniversaryProp && !keepAnniversary && (fields.anniversary || mode === "replace")) {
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
 * `EventFields`, read through the column mapping. `title` is the frontmatter value, or
 * undefined when it is not text or a number (always so for `titleProp` `"__filename__"`, which is no
 * frontmatter key) — the caller picks its own fallback (a filename, a date-prefix-stripped
 * filename, or blank).
 * `tag` is the first `linear-calendar/*` subtag; a note with only the bare gate tag has none.
 */
export function readEventFields(fm: Frontmatter, mapping: ColumnMapping): { date: CalendarDay | null; fields: EventFields } {
	const { tags, icon, anniversary, description } = extractDisplayFields(fm, mapping);
	const dateEnd = mapping.endDateProp ? parseDateString(fm[mapping.endDateProp]) : null;
	const remindOn = mapping.remindProp ? parseDateString(fm[mapping.remindProp]) : null;
	return {
		date: parseDateString(fm[mapping.startDateProp]),
		fields: {
			title: textValue(fm[mapping.titleProp]),
			tag: tags[0],
			anniversary,
			icon,
			dateEnd: dateEnd ?? undefined,
			description,
			remindOn: remindOn ?? undefined,
		},
	};
}

/** The values `readEventFields` leaves out because they can't be read, for the edit form to show. */
export function readUnreadableValues(fm: Frontmatter, mapping: ColumnMapping): UnreadableValues {
	const read = (prop: string, isUnreadable: (value: unknown) => boolean): string | undefined => {
		const value = prop ? fm[prop] : undefined;
		if (!isUnreadable(value)) return undefined;
		return typeof value === "string" ? value : JSON.stringify(value);
	};
	return {
		title: read(mapping.titleProp, isUnreadableText),
		icon: read(mapping.iconProp, isUnreadableText),
		description: read(mapping.descriptionProp, isUnreadableText),
		anniversary: read(mapping.anniversaryProp, isUnreadableFlag),
		dateEnd: read(mapping.endDateProp, isUnreadableDate),
		remindOn: read(mapping.remindProp, isUnreadableDate),
	};
}
