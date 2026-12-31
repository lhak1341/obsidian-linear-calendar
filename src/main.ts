import { Platform, Plugin, WorkspaceLeaf } from "obsidian";
import type { CalendarItem, PluginSettings } from "./types";
import { DEFAULT_SETTINGS, VIEW_TYPE_LINEAR_CALENDAR } from "./constants";
import { LinearCalendarView } from "./view/LinearCalendarView";
import { PhoneCalendarView } from "./view/PhoneCalendarView";
import { LinearCalendarSettingTab } from "./settings";
import { FrontmatterScanner } from "./data/FrontmatterScanner";
import type { DataSource } from "./data/DataSource";
import { ObsidianEventNotes } from "./EventNotes";
import { DailyNotes } from "./DailyNotes";
import { SettingsChanges } from "./SettingsChanges";
import { openEventForm } from "./openEventForm";
import { RollingStrip } from "./view/RollingStrip";
import type { CalendarDeps } from "./view/CalendarRenderer";
import type { RollingStripHandle } from "./view/RollingStrip";
import { loadSettingsFrom } from "./savedSettings";
import { calendarDay } from "./utils/calendarDay";

export type { RollingStripHandle };

export default class LinearCalendarPlugin extends Plugin {
	settings: PluginSettings = DEFAULT_SETTINGS;
	private scanner!: DataSource;
	private eventNotes!: ObsidianEventNotes;
	private dailyNotes!: DailyNotes;
	private settingsChanges = new SettingsChanges();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.scanner = new FrontmatterScanner(this.app, this, () => this.settings.defaultMapping);
		this.eventNotes = new ObsidianEventNotes(this.app, () => this.settings);
		this.dailyNotes = new DailyNotes(this.app, this);

		this.registerView(VIEW_TYPE_LINEAR_CALENDAR, (leaf: WorkspaceLeaf) => {
			// Phones only: a tablet has the room for the year, and gets its tap panels from CalendarRenderer.
			const View = Platform.isPhone ? PhoneCalendarView : LinearCalendarView;
			return new View(leaf, this.calendarDeps());
		});

		this.addCommand({
			id: "open-linear-calendar",
			name: "Open",
			callback: () => this.activateView(),
		});

		this.addCommand({
			id: "create-event",
			name: "Create event",
			callback: () => openEventForm(this.calendarDeps()),
		});

		this.addSettingTab(new LinearCalendarSettingTab(this.app, this));
	}

	onunload(): void {

	}

	async loadSettings(): Promise<void> {
		this.settings = await loadSettingsFrom(this);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.settingsChanges.notify();
	}

	/** Items keep their own span, not cut to the year. For the settings tab; no other plugin calls it. */
	itemsInYear(year: number): CalendarItem[] {
		return this.scanner.items(calendarDay(year, 0, 1), calendarDay(year, 11, 31));
	}

	/**
	 * Public API: `obsidian-lhak-dashboard` calls it at runtime, so a signature change needs both
	 * repos. `RollingStrip` says when `onRangeChange` fires.
	 */
	mountRollingStrip(
		container: HTMLElement,
		categoriesEl: HTMLElement,
		onRangeChange?: (start: Date, end: Date) => void,
	): RollingStripHandle {
		return new RollingStrip(this.calendarDeps(), container, categoriesEl, onRangeChange);
	}

	/** Built per host, once `onload` has made the collaborators. */
	private calendarDeps(): CalendarDeps {
		return {
			app: this.app,
			source: this.scanner,
			dailyNotes: this.dailyNotes,
			eventNotes: this.eventNotes,
			getSettings: () => this.settings,
			settingsChanges: this.settingsChanges,
		};
	}

	private async activateView(): Promise<void> {
		const { workspace } = this.app;

		let leaf = workspace.getLeavesOfType(VIEW_TYPE_LINEAR_CALENDAR)[0];
		if (!leaf) {
			leaf = workspace.getLeaf("tab");
			await leaf.setViewState({
				type: VIEW_TYPE_LINEAR_CALENDAR,
				active: true,
			});
		}

		if (leaf) {
			await workspace.revealLeaf(leaf);
		}
	}
}
