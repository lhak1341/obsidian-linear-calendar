import { Notice, setIcon } from "obsidian";
import { rankIconSuggestions } from "@lhak/style/obsidian-helpers";
import type { DataSource } from "../data/DataSource";
import { REMIND_SHORTCUTS, moveEnd, moveStart, remindShortcutOf, takeRemindShortcut, type EventFormState } from "../eventForm";
import { getLucideIconTags, lucideIconNames, resolveLucideIconId } from "../lucide-icons";
import type { PluginSettings } from "../types";
import { addMonthsClamped, calendarDay, dayParts, daysInMonth, formatDayLabel, formatMonthLabel, parseDateString, today, yearOf, type CalendarDay } from "../utils/calendarDay";
import { categoryLabel, categoryOf } from "../utils/category";
import { weekdayLabel } from "./dayMarks";

/** What a picker reads and changes. */
export interface PickerHost {
	readonly source: DataSource;
	/** Read at call time — settings are mutable. */
	getSettings: () => PluginSettings;
	/** The tags the category picker offers. */
	categories(): readonly string[];
	/** A category's CSS colour, the same for as long as the form is open. */
	colourOf(category: string): string;
	/** The form as it stands: read it again after a `change`. */
	form(): EventFormState;
	change(form: EventFormState): void;
	close(): void;
}

/** Draws one field's picker into `parent`; a picker redraws itself after its own changes. */
export type Picker = (parent: HTMLElement, host: PickerHost) => void;

/** A form's date in words, with its year when that is not this one; "" for none. */
export function dateText(value: string): string {
	const day = parseDateString(value);
	if (day === null) return "";
	return yearOf(day) === yearOf(today()) ? formatDayLabel(day) : `${formatDayLabel(day)} ${yearOf(day)}`;
}

interface OptionInit {
	cls: string;
	/** The accessible name when `text` does not say it. */
	label?: string;
	text?: string;
	pressed?: boolean;
}

function addOption(parent: HTMLElement, { cls, label, text, pressed }: OptionInit, onTap: () => void): HTMLElement {
	const button = parent.createEl("button", { cls, text });
	if (label !== undefined) button.setAttr("aria-label", label);
	if (pressed !== undefined) button.setAttr("aria-pressed", String(pressed));
	button.addEventListener("click", onTap);
	return button;
}

/** 1 = Monday, which starts the month grid's weeks. */
const WEEK_START = 1;
/** A month grid's day has room for this many dots. */
const MAX_DOTS = 3;

/** A month grid with a tab for each end of the event. */
export const datePicker: Picker = (parent, host) => {
	const { japaneseWeekdayLabels } = host.getSettings();
	const firstOfMonth = (date: CalendarDay) => calendarDay(yearOf(date), dayParts(date).month, 1);
	let picking: "start" | "end" = "start";
	let month = firstOfMonth(parseDateString(host.form().dateStr) ?? today());

	const pick = (date: CalendarDay): void => {
		const moved = picking === "start" ? moveStart(host.form(), date) : moveEnd(host.form(), date);
		if (!moved) {
			new Notice("That is before the start.");
			return;
		}
		host.change(moved);
		draw();
	};

	const drawTabs = (): void => {
		const tabs = parent.createDiv({ cls: "lc-capture-tabs" });
		const { dateStr, dateEndStr } = host.form();
		const addTab = (which: "start" | "end", name: string, value: string): void => {
			const tab = addOption(tabs, { cls: "lc-capture-tab", label: `${name}: ${value}`, pressed: picking === which }, () => {
				picking = which;
				month = firstOfMonth(parseDateString(which === "end" ? dateEndStr : dateStr) ?? month);
				draw();
			});
			tab.createSpan({ cls: "lc-capture-tab-name", text: name });
			tab.createSpan({ text: value });
		};
		addTab("start", "Starts", dateText(dateStr));
		addTab("end", "Ends", dateText(dateEndStr) || "Same day");
		if (!dateEndStr) return;
		const clear = addOption(tabs, { cls: "lc-capture-clear clickable-icon", label: "Clear end date" }, () => {
			picking = "start";
			host.change({ ...host.form(), dateEndStr: "" });
			draw();
		});
		setIcon(clear, "x");
	};

	const drawMonth = (): void => {
		const nav = parent.createDiv({ cls: "lc-capture-month" });
		const addStep = (icon: string, label: string, months: number): void => {
			setIcon(addOption(nav, { cls: "lc-capture-step clickable-icon", label }, () => {
				month = addMonthsClamped(month, months);
				draw();
			}), icon);
		};
		addStep("chevron-left", "Previous month", -1);
		nav.createSpan({ cls: "lc-capture-month-name", text: formatMonthLabel(month) });
		addStep("chevron-right", "Next month", 1);

		const { year, month: monthIndex, weekday } = dayParts(month);
		const days = daysInMonth(year, monthIndex);
		const items = host.source.items(month, calendarDay(year, monthIndex, days));
		const form = host.form();
		const start = parseDateString(form.dateStr);
		// An end before the start is drawn as none.
		const end = start === null ? null : Math.max(start, parseDateString(form.dateEndStr) ?? start);

		const grid = parent.createDiv({ cls: "lc-capture-days" });
		if (form.tag) grid.style.setProperty("--lc-hue", host.colourOf(form.tag));
		for (let i = 0; i < 7; i++) {
			grid.createSpan({ cls: "lc-capture-weekday", text: weekdayLabel((WEEK_START + i) % 7, japaneseWeekdayLabels), attr: { "aria-hidden": "true" } });
		}
		for (let blank = (weekday - WEEK_START + 7) % 7; blank > 0; blank--) grid.createSpan();
		for (let dayOfMonth = 1; dayOfMonth <= days; dayOfMonth++) {
			const date = calendarDay(year, monthIndex, dayOfMonth);
			const inEvent = start !== null && end !== null && date >= start && date <= end;
			const cell = addOption(grid, { cls: "lc-capture-day", label: formatDayLabel(date), pressed: inEvent }, () => pick(date));
			cell.toggleClass("lc-capture-day-start", date === start);
			cell.toggleClass("lc-capture-day-end", date === end);
			cell.toggleClass("lc-capture-day-today", date === today());
			cell.createSpan({ text: String(dayOfMonth) });
			// Only what starts that day: a dot for every running event would fill a crowded month.
			const dots = cell.createSpan({ cls: "lc-capture-dots" });
			for (const item of items.filter((i) => i.dateStart === date).slice(0, MAX_DOTS)) {
				dots.createSpan({ cls: "lc-capture-dot" }).style.setProperty("--lc-hue", host.colourOf(categoryOf(item)));
			}
		}
	};

	const draw = (): void => {
		parent.empty();
		drawTabs();
		drawMonth();
	};
	draw();
};

/** Every category as a chip in its hue; tapping the chosen one takes it back. */
export const categoryPicker: Picker = (parent, host) => {
	const options = parent.createDiv({ cls: "lc-capture-options" });
	const chosen = host.form().tag;
	const categories = host.categories();
	if (categories.length === 0) options.createDiv({ cls: "lc-panel-empty", text: "No categories yet. Add one in the plugin's settings." });
	for (const tag of categories) {
		const option = addOption(options, { cls: "lc-capture-category", label: categoryLabel(tag), pressed: tag === chosen }, () => {
			host.change({ ...host.form(), tag: tag === chosen ? "" : tag });
			host.close();
		});
		option.style.setProperty("--lc-hue", host.colourOf(tag));
		const iconId = resolveLucideIconId(host.getSettings().iconMap[tag]);
		if (iconId) setIcon(option.createSpan({ cls: "lc-capture-icon" }), iconId);
		option.createSpan({ text: categoryLabel(tag) });
	}
};

/** Offered before anything is searched for, after the form's own icon and the categories'. */
const COMMON_ICONS = [
	"cake", "gift", "music", "dumbbell", "car", "train-front", "plane", "bed", "house", "shopping-cart", "baby", "dog",
	"film", "coffee", "utensils", "pill", "stethoscope", "graduation-cap", "book-open", "briefcase", "phone", "trophy",
];
const MAX_ICONS = 60;

/** A search box over a grid of drawings. "Auto" leaves the icon empty, so the category's is used. */
export const iconPicker: Picker = (parent, host) => {
	const chosen = host.form().icon;
	const names = lucideIconNames();
	const search = parent.createEl("input", {
		cls: "lc-capture-field lc-capture-search",
		attr: { type: "text", placeholder: "Search icons", "aria-label": "Search icons", enterkeyhint: "search", autocapitalize: "off", autocomplete: "off" },
	});
	const grid = parent.createDiv({ cls: "lc-capture-icons" });
	const take = (icon: string): void => {
		host.change({ ...host.form(), icon });
		host.close();
	};
	const draw = (): void => {
		grid.empty();
		addOption(grid, { cls: "lc-capture-icon-option", label: "Use the category's icon", text: "Auto", pressed: chosen === "" }, () => take(""));
		const offered = search.value.trim()
			? rankIconSuggestions(search.value, names, getLucideIconTags)
			: [...new Set([chosen, ...Object.values(host.getSettings().iconMap), ...COMMON_ICONS])];
		for (const name of offered.slice(0, MAX_ICONS)) {
			const iconId = resolveLucideIconId(name);
			if (iconId) setIcon(addOption(grid, { cls: "lc-capture-icon-option", label: name, pressed: name === chosen }, () => take(name)), iconId);
		}
	};
	search.addEventListener("input", draw);
	draw();
};

export const descriptionPicker: Picker = (parent, host) => {
	const area = parent.createEl("textarea", { cls: "lc-capture-field", attr: { rows: 5, placeholder: "Description", "aria-label": "Description" } });
	area.value = host.form().description;
	area.addEventListener("input", () => host.change({ ...host.form(), description: area.value }));
	// Inside the tap on the chip, or iOS shows no keyboard.
	area.focus({ preventScroll: true });
};

/** Never, one of the shortcuts, or a date of its own. */
export const remindPicker: Picker = (parent, host) => {
	const draw = (): void => {
		parent.empty();
		const options = parent.createDiv({ cls: "lc-capture-options" });
		const form = host.form();
		const onDate = form.remindEnabled && form.remindMode === "exact";
		const add = (text: string, pressed: boolean, next: () => EventFormState): void => {
			addOption(options, { cls: "lc-capture-option", text, pressed }, () => {
				host.change(next());
				draw();
			});
		};
		add("Never", !form.remindEnabled, () => ({ ...host.form(), remindEnabled: false }));
		for (const shortcut of REMIND_SHORTCUTS) {
			add(shortcut.label, remindShortcutOf(form) === shortcut, () => takeRemindShortcut(host.form(), shortcut));
		}
		add("On a date", onDate, () => ({ ...host.form(), remindEnabled: true, remindMode: "exact" }));
		if (!onDate) return;
		const input = parent.createEl("input", { cls: "lc-capture-field", attr: { type: "date", "aria-label": "Remind on" } });
		input.value = form.remindStr;
		input.addEventListener("input", () => host.change({ ...host.form(), remindStr: input.value }));
	};
	draw();
};
