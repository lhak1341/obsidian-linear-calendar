import { Notice, TFile, type App } from "obsidian";
import type { EventNotes } from "./EventNotes";
import type { PluginSettings } from "./types";
import { readEventFields, readUnreadableValues } from "./eventFields";
import { buildEventFields, emptyFormState, formStateFromFields, type EventFormState } from "./eventForm";
import type { CalendarDay } from "./utils/calendarDay";

/** Between a note and the form, for both of its surfaces: `CreateEventModal` and the phone's `CaptureBar`. */

/** A blank form dated `day`, filled from the note at `editFilePath` when there is one. */
export function openFormState(app: App, settings: PluginSettings, day: CalendarDay, editFilePath?: string): EventFormState {
	const blank = emptyFormState(day);
	const file = editFilePath === undefined ? null : app.vault.getAbstractFileByPath(editFilePath);
	if (!(file instanceof TFile)) return blank;
	const mapping = settings.defaultMapping;
	const fm = app.metadataCache.getFileCache(file)?.frontmatter ?? {};

	const { date, fields } = readEventFields(fm, mapping);
	const title = mapping.titleProp === "__filename__" ? file.basename : fields.title;
	return formStateFromFields(date, { ...fields, title }, blank, readUnreadableValues(fm, mapping));
}

/** Whether the form can only show the title: it is an existing note's filename, and saving never renames. */
export function isTitleFixed(settings: PluginSettings, editFilePath?: string): boolean {
	return !!editFilePath && settings.defaultMapping.titleProp === "__filename__";
}

/** Writes the form to the note at `editFilePath`, or to a new one. False, writing nothing, when the form can't be submitted; a Notice says why. */
export function submitForm(form: EventFormState, eventNotes: EventNotes, settings: PluginSettings, editFilePath?: string): boolean {
	const built = buildEventFields(form, { remindProp: settings.defaultMapping.remindProp });
	if (!built.ok) {
		if (built.error) new Notice(built.error);
		return false;
	}
	const options = { ...built.fields, openAfterCreate: false };
	if (editFilePath) void eventNotes.update(editFilePath, built.date, options);
	else void eventNotes.create(built.date, options);
	return true;
}
