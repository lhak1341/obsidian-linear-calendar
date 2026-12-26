import { Notice, type App } from "obsidian";
import type { CalendarItem, DropCommitFn } from "../types";
import type { DailyNotes } from "../DailyNotes";
import { openEventForm, type EventFormDeps } from "../openEventForm";
import type { CalendarDay } from "../utils/calendarDay";
import { eventNoteConfig, isEventNotePath } from "../utils/eventNotePath";

export interface CalendarInteractions {
	onDropCommit: DropCommitFn;
	/** Resolves `false` when the promotion failed, so the clicked ghost can be clicked again. */
	onReminderClick: (item: CalendarItem) => Promise<boolean>;
	onEditNote: (filePath: string) => void;
	/** Whether `onEditNote` applies: only notes the Create-event flow could have written (directly in the event folder). */
	canEditNote: (filePath: string) => boolean;
}

/**
 * The note-mutating callbacks of every calendar: write a drag's dates, promote a reminder ghost,
 * edit an event (and whether a note can be edited). `CalendarRenderer` and `TapPanels` build them from their deps;
 * no host wires them. None repaints: the scanner's `onChange` brings each write to the calendar.
 */
export function createInteractions(deps: EventFormDeps): CalendarInteractions {
	const { eventNotes, getSettings } = deps;
	return {
		onDropCommit: async (filePath, oldStart, newStart, newEnd) => {
			await eventNotes.move(filePath, oldStart, newStart, newEnd);
		},
		onReminderClick: (item) => eventNotes.promoteReminder(item.filePath),
		onEditNote: (filePath) => openEventForm(deps, { editFilePath: filePath }),
		canEditNote: (filePath) => isEventNotePath(filePath, eventNoteConfig(getSettings())),
	};
}

/** Creates `day`'s daily note and opens it. calendar-notes reports its own failures; any other is logged and shown as a Notice. */
export async function createDailyNote(app: App, dailyNotes: DailyNotes, day: CalendarDay): Promise<void> {
	try {
		const file = await dailyNotes.create(day);
		if (!file) return;
		await app.workspace.openLinkText(file.path, "", false);
	} catch (err) {
		console.error("[linear-calendar] create daily note failed:", err);
		new Notice("Failed to create daily note.");
	}
}
