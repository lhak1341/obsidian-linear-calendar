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

/** None of these repaints: the scanner's `onChange` brings each write to the calendar. */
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

/** No file means calendar-notes has already told the user why. */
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
