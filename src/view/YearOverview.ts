import { setIcon, type App } from "obsidian";
import { hueColour } from "../constants";
import { calendarDay, today, type CalendarDay } from "../utils/calendarDay";
import { resolveRange } from "../utils/viewRange";
import type { SliceDays } from "./DayList";
import { drawItemIcon } from "./itemIcon";
import { Panel } from "./TapPanels";

export interface YearOverviewHost {
	slice: SliceDays;
	iconMap: () => Record<string, string>;
	/** A tapped month's first day; the year has closed by then. */
	onPick: (monthStart: CalendarDay) => void;
}

/**
 * The full-screen year on a phone: twelve date-aligned rows of bars in their hues, with icons where
 * they fit and no titles. Opens on `year`, pages by year, and closes on a tapped month.
 */
export function openYearOverview(app: App, year: number, host: YearOverviewHost): void {
	new Panel(app, "", (panel) => {
		panel.modalEl.addClass("lc-year");
		const head = panel.contentEl.createDiv({ cls: "lc-year-head" });
		const rowsEl = panel.contentEl.createDiv({ cls: "lc-year-rows" });

		const pageButton = (icon: string, label: string, step: number): void => {
			const button = head.createEl("button", { cls: "lc-year-page clickable-icon", attr: { "aria-label": label } });
			setIcon(button, icon);
			button.addEventListener("click", () => {
				year += step;
				draw();
			});
		};
		pageButton("chevron-left", "Previous year", -1);
		const nameEl = head.createSpan({ cls: "lc-year-name" });
		pageButton("chevron-right", "Next year", 1);

		const draw = (): void => {
			nameEl.setText(String(year));
			drawYear(rowsEl, year, host, (monthStart) => {
				panel.close();
				host.onPick(monthStart);
			});
		};
		draw();
	}).open();
}

function drawYear(parent: HTMLElement, year: number, host: YearOverviewHost, pick: (monthStart: CalendarDay) => void): void {
	// Always date-aligned: the phone leaves the weekday setting to the desktop.
	const range = resolveRange({ kind: "year", year, alignMode: "date" });
	const { items, hueOf } = host.slice(range.first, range.last);
	const layout = range.layoutBars(items);
	const now = today();

	parent.empty();
	range.rows.forEach(({ label, columns, cells }, month) => {
		const rowEl = parent.createEl("button", { cls: "lc-year-row", attr: { "aria-label": `${label} ${year}` } });
		rowEl.addEventListener("click", () => pick(calendarDay(year, month, 1)));
		rowEl.createSpan({ cls: "lc-year-month", text: label });
		const daysEl = rowEl.createSpan({ cls: "lc-year-days" });
		const place = (el: HTMLElement, column: number, days: number): void => {
			el.style.left = `${(column / columns) * 100}%`;
			el.style.width = `${(days / columns) * 100}%`;
		};

		for (const { date, column, weekday } of cells) {
			if (weekday === 0 || weekday === 6) place(daysEl.createSpan({ cls: "lc-year-weekend" }), column, 1);
			if (date === now) place(daysEl.createSpan({ cls: "lc-year-today" }), column, 1);
		}

		const placements = layout.placementsFor(month);
		daysEl.style.setProperty("--lc-lanes", String(Math.max(1, ...placements.map(({ lane }) => lane + 1))));
		for (const { segment: { item, startDay, endDay }, lane } of placements) {
			const bar = daysEl.createSpan({ cls: "lc-year-bar" });
			place(bar, startDay - 1, endDay - startDay + 1);
			bar.style.setProperty("--lc-lane", String(lane));
			bar.style.setProperty("--lc-hue", hueColour(hueOf(item)));
			bar.toggleClass("lc-year-reminder", item.kind === "reminder");
			drawItemIcon(bar, item, host.iconMap(), "lc-year-icon");
		}
	});
}
