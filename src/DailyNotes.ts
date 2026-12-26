import { debounce, type App, type Component, type Debouncer, type EventRef, type TFile } from "obsidian";
import { formatISODate, type CalendarDay } from "./utils/calendarDay";

/** The part of `obsidian-calendar-notes`' `api` used here (its `src/api.ts`). A day is `YYYY-MM-DD`. */
interface CalendarNotesApi {
	getDailyNote(day: string): TFile | null;
	/** Null: not created, and the user has already been told why. */
	getOrCreateDailyNote(day: string): Promise<TFile | null>;
}

interface AppInternal {
	plugins: { plugins: Record<string, { api?: CalendarNotesApi | null } | undefined> };
	workspace: { on(name: "calendar-notes:changed", cb: () => void): EventRef };
}

/** Quiet period before subscribers hear about a burst of changes. */
const CHANGE_DEBOUNCE_MS = 300;

/**
 * The vault's daily notes, looked up by calendar day. `obsidian-calendar-notes` finds and creates
 * them; without it there are none, and none can be created.
 *
 * It may load after this plugin, or be reloaded or turned off at any time, so its `api` is looked up
 * for every call and never kept. Its workspace event also fires when the `api` comes or goes.
 */
export class DailyNotes {
	private subscribers = new Set<() => void>();
	private notifySubscribers: Debouncer<[], void>;

	/** `owner` scopes the event listener and the pending notification to its unload. */
	constructor(private app: App, owner: Component) {
		this.notifySubscribers = debounce(() => {
			for (const cb of [...this.subscribers]) cb();
		}, CHANGE_DEBOUNCE_MS, true);
		const { workspace } = app as unknown as AppInternal;
		owner.registerEvent(workspace.on("calendar-notes:changed", () => this.notifySubscribers()));
		owner.register(() => this.notifySubscribers.cancel());
	}

	private api(): CalendarNotesApi | null {
		return (this.app as unknown as AppInternal).plugins.plugins["obsidian-calendar-notes"]?.api ?? null;
	}

	/** Whether to offer creating a note at all. */
	canCreate(): boolean {
		return this.api() !== null;
	}

	get(day: CalendarDay): TFile | undefined {
		return this.api()?.getDailyNote(formatISODate(day)) ?? undefined;
	}

	/** The day's note, created with its template and rollover. Null if it was not, and the user knows why. */
	async create(day: CalendarDay): Promise<TFile | null> {
		const api = this.api();
		if (!api) throw new Error("obsidian-calendar-notes is not running");
		return api.getOrCreateDailyNote(formatISODate(day));
	}

	/**
	 * Calls `cb` (debounced, no arguments) after daily notes may have changed. Repaint by calling
	 * `get` again. Returns the unsubscribe.
	 */
	onChange(cb: () => void): () => void {
		this.subscribers.add(cb);
		return () => { this.subscribers.delete(cb); };
	}
}
