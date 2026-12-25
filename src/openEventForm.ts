import { Platform, type App } from "obsidian";
import { CreateEventModal } from "./CreateEventModal";
import type { DataSource } from "./data/DataSource";
import type { EventNotes } from "./EventNotes";
import type { PluginSettings } from "./types";
import type { CalendarDay } from "./utils/calendarDay";
import { CaptureBar } from "./view/CaptureBar";

export interface EventFormDeps {
	app: App;
	source: DataSource;
	eventNotes: EventNotes;
	/** Read at call time — settings are mutable. */
	getSettings: () => PluginSettings;
}

/**
 * Opens the create form on `day` (today when absent), or the edit form on the note at
 * `editFilePath`: the capture bar on a phone, the modal elsewhere, a tablet included. Call it
 * straight from the tap: iOS raises the keyboard only for a focus made inside one.
 */
export function openEventForm(deps: EventFormDeps, { day, editFilePath }: { day?: CalendarDay; editFilePath?: string } = {}): void {
	const form = Platform.isPhone
		? new CaptureBar(deps, day, editFilePath)
		: new CreateEventModal(deps.app, deps.eventNotes, deps.getSettings(), day, editFilePath);
	form.open();
}
