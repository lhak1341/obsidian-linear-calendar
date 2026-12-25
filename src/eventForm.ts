import type { EventFields, UnreadableValues } from "./eventFields";
import { addDays, addMonthsClamped, formatISODate, parseDateString, type CalendarDay } from "./utils/calendarDay";

export type RemindUnit = "days" | "weeks" | "months" | "years";

/** What the create/edit form holds: raw widget values, dates as `YYYY-MM-DD` or "". */
export interface EventFormState {
	title: string;
	tag: string;
	icon: string;
	anniversary: boolean;
	description: string;
	dateStr: string;
	dateEndStr: string;
	remindEnabled: boolean;
	remindMode: "relative" | "exact";
	remindStr: string;
	remindAmount: string;
	remindUnit: RemindUnit;
	/** What the edited note holds but the form can't show. A save keeps it unless a new value replaces it, the reminder is off, or the anniversary switch was moved. */
	unreadable: UnreadableValues;
}

export type BuiltEventFields =
	| { ok: true; date: CalendarDay; fields: EventFields }
	/** `error` is a message to show; absent when the form is simply not submittable yet (no date). */
	| { ok: false; error?: string };

/** A blank form dated `date`. */
export function emptyFormState(date: CalendarDay): EventFormState {
	return {
		title: "",
		tag: "",
		icon: "",
		anniversary: false,
		description: "",
		dateStr: formatISODate(date),
		dateEndStr: "",
		remindEnabled: false,
		remindMode: "relative",
		remindStr: "",
		remindAmount: "",
		remindUnit: "days",
		unreadable: {},
	};
}

function parseInput(value: string): CalendarDay | undefined {
	return parseDateString(value) ?? undefined;
}

function addToDate(date: CalendarDay, amount: number, unit: RemindUnit): CalendarDay {
	switch (unit) {
		case "days": return addDays(date, amount);
		case "weeks": return addDays(date, amount * 7);
		case "months": return addMonthsClamped(date, amount);
		case "years": return addMonthsClamped(date, amount * 12);
	}
}

function remindAmount(state: EventFormState): number | undefined {
	const amount = Number(state.remindAmount);
	return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}

function remindDate(state: EventFormState, eventDate: CalendarDay): CalendarDay | undefined {
	if (state.remindMode === "exact") return parseInput(state.remindStr);
	const amount = remindAmount(state);
	return amount === undefined ? undefined : addToDate(eventDate, amount, state.remindUnit);
}

/**
 * Form → note fields. `remindProp` is the mapping's reminder property; when it is empty
 * the reminder is dropped whatever the form says.
 */
export function buildEventFields(state: EventFormState, { remindProp }: { remindProp: string }): BuiltEventFields {
	const date = parseInput(state.dateStr);
	if (date === undefined) return { ok: false };
	const dateEnd = parseInput(state.dateEndStr);
	if (dateEnd !== undefined && dateEnd < date) return { ok: false, error: "End date is before the start date." };
	const remindOn = remindProp && state.remindEnabled ? remindDate(state, date) : undefined;
	const removeUnreadable = state.unreadable.remindOn !== undefined && !state.remindEnabled;
	return {
		ok: true,
		date,
		fields: {
			title: state.title,
			tag: state.tag || undefined,
			icon: state.icon || undefined,
			anniversary: state.unreadable.anniversary === undefined ? state.anniversary : undefined,
			dateEnd,
			description: state.description || undefined,
			remindOn: remindOn ?? (removeUnreadable ? null : undefined),
		},
	};
}

/** The form after the user moved the anniversary switch: its position now replaces a value the form couldn't read. */
export function moveAnniversarySwitch(state: EventFormState, anniversary: boolean): EventFormState {
	return { ...state, anniversary, unreadable: { ...state.unreadable, anniversary: undefined } };
}

/** The message to show under a field: what a save does with the note's unreadable value. Null when there is none or a new value replaces it. */
export function unreadableMessage(state: EventFormState, field: keyof UnreadableValues): string | null {
	const value = state.unreadable[field];
	if (value === undefined) return null;
	if (field === "title" || field === "icon" || field === "description") {
		return state[field].trim() ? null : `The note's ${field} (${value}) isn't text, so it is kept. Enter a new one to replace it.`;
	}
	if (field === "anniversary") return `The note's anniversary value "${value}" can't be read, so it is kept. Move the switch to replace it.`;
	const kept = (name: string) => `The note's ${name} "${value}" can't be read, so it is kept. Enter a date to replace it.`;
	if (field === "dateEnd") return parseInput(state.dateEndStr) === undefined ? kept("end date") : null;
	if (!state.remindEnabled) return `The note's reminder date "${value}" will be removed when you save.`;
	const entered = state.remindMode === "exact" ? parseInput(state.remindStr) : remindAmount(state);
	return entered === undefined ? kept("reminder date") : null;
}

/**
 * Note fields → form, laid over `base` (what the form shows for anything the note lacks).
 * A stored reminder is always shown as an exact date, left empty when it is `unreadable`.
 */
export function formStateFromFields(
	date: CalendarDay | null | undefined,
	fields: EventFields,
	base: EventFormState,
	unreadable: UnreadableValues = {},
): EventFormState {
	const remindStr = fields.remindOn != null ? formatISODate(fields.remindOn) : unreadable.remindOn !== undefined ? "" : undefined;
	return {
		...base,
		title: fields.title ?? "",
		tag: fields.tag ?? "",
		icon: fields.icon || base.icon,
		anniversary: fields.anniversary ?? false,
		description: fields.description || base.description,
		dateStr: date != null ? formatISODate(date) : base.dateStr,
		dateEndStr: fields.dateEnd !== undefined ? formatISODate(fields.dateEnd) : base.dateEndStr,
		...(remindStr !== undefined ? { remindEnabled: true, remindMode: "exact" as const, remindStr } : {}),
		unreadable,
	};
}
