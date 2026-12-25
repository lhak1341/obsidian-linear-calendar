import { Modal, setIcon, type App } from "obsidian";
import { hueColour } from "../constants";
import { CreateEventModal } from "../CreateEventModal";
import type { CalendarItem, TagHue } from "../types";
import { formatDayLabel, formatEndLabel, yearOf, type CalendarDay } from "../utils/calendarDay";
import { describeItem } from "../utils/calendarItems";
import { visibleItems } from "../utils/category";
import { createDailyNote, createInteractions, type CalendarInteractions } from "./calendarInteractions";
import type { CalendarDeps } from "./CalendarRenderer";
import { drawItemIcon } from "./itemIcon";

/** A panel over the calendar. Obsidian's Modal, so the back gesture and a tap outside close it. */
export class Panel extends Modal {
	constructor(app: App, private title: string, private draw: (panel: Panel) => void) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("lc-panel");
		// lk-root: the hues resolve only under it, and a modal sits outside the view's.
		this.contentEl.addClass("lk-root");
		this.setTitle(this.title);
		this.draw(this);
	}

	onClose(): void {
		this.contentEl.empty();
	}

	/** Closes the panel, then runs `run`. */
	addAction(icon: string, label: string, run: () => void): void {
		const button = this.contentEl.createEl("button", { cls: "lc-panel-action" });
		setIcon(button.createSpan({ cls: "lc-panel-action-icon" }), icon);
		button.createSpan({ text: label });
		button.addEventListener("click", () => {
			this.close();
			run();
		});
	}
}

/** What the panels read from the calendar that opens them. */
export interface TapPanelSource {
	hiddenCategories: Set<string>;
	/** The hue the calendar draws the item in: automatic hues depend on everything it covers. */
	hueOf: (item: CalendarItem) => TagHue;
}

/** What a tap opens on a touch device: an item's details panel, or a day's day panel. */
export class TapPanels {
	private interactions: CalendarInteractions;

	constructor(private deps: CalendarDeps, private source: TapPanelSource) {
		this.interactions = createInteractions(deps);
	}

	/**
	 * Shows the item. Opening its note, editing it and promoting a reminder each take a second tap.
	 * `hue` is for a caller that draws days the calendar does not cover.
	 */
	openItem(item: CalendarItem, hue = this.source.hueOf(item)): void {
		const { title, dates, tagLabels, ageLabel, description } = describeItem(item);
		new Panel(this.deps.app, title, (panel) => {
			const meta = panel.contentEl.createDiv({ cls: "lc-panel-meta" });
			this.drawSwatch(meta, item, hue);
			meta.createSpan({ text: [dates, ...tagLabels, ...(ageLabel ? [ageLabel] : [])].join(" · ") });
			if (description) panel.contentEl.createDiv({ cls: "lc-panel-description", text: description });

			const { filePath } = item;
			if (item.kind === "reminder") {
				panel.addAction("file-plus", "Create note from reminder", () => void this.interactions.onReminderClick(item));
				panel.addAction("file-text", "Open source note", () => this.openNote(filePath));
				return;
			}
			panel.addAction("file-text", "Open note", () => this.openNote(filePath));
			if (this.interactions.canEditNote(filePath)) {
				panel.addAction("pencil", "Edit", () => this.interactions.onEditNote(filePath));
			}
		}).open();
	}

	/** Shows the day's items, read from the data source: a bar layout drops those past the lane cap. */
	openDay(day: CalendarDay): void {
		const { app, dailyNotes, eventNotes, getSettings, source } = this.deps;
		new Panel(app, `${formatDayLabel(day)} ${yearOf(day)}`, (panel) => {
			const items = visibleItems(source.items(day, day), this.source.hiddenCategories);
			if (items.length === 0) panel.contentEl.createDiv({ cls: "lc-panel-empty", text: "Nothing on this day." });
			for (const item of items) {
				const row = panel.contentEl.createEl("button", { cls: "lc-panel-row" });
				this.drawSwatch(row, item, this.source.hueOf(item));
				row.createSpan({ cls: "lc-item-title", text: item.title });
				if (item.dateEnd > day) row.createSpan({ cls: "lc-panel-note", text: `until ${formatEndLabel(item.dateEnd, day)}` });
				row.addEventListener("click", () => {
					panel.close();
					this.openItem(item);
				});
			}

			panel.addAction("calendar-plus", "Create event", () => new CreateEventModal(app, eventNotes, getSettings(), day).open());
			const dailyNote = dailyNotes.get(day);
			if (dailyNote) panel.addAction("file-text", "Open daily note", () => this.openNote(dailyNote.path));
			else panel.addAction("file-plus", "Create daily note", () => void createDailyNote(app, dailyNotes, day));
		}).open();
	}

	private openNote(path: string): void {
		void this.deps.app.workspace.openLinkText(path, "", false);
	}

	/** The item's icon on its hue. */
	private drawSwatch(parent: HTMLElement, item: CalendarItem, hue: TagHue): void {
		const swatch = parent.createSpan({ cls: "lc-panel-swatch" });
		swatch.style.setProperty("--lc-hue", hueColour(hue));
		drawItemIcon(swatch, item, this.deps.getSettings().iconMap, "lc-panel-swatch-icon");
	}
}
