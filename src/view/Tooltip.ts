import { describeItem } from "../utils/calendarItems";
import type { BarInfo } from "./BarRenderer";
import { hueColour } from "../constants";
import { formatDayLabel, type CalendarDay } from "../utils/calendarDay";

/** What a hovered grid element stands for, looked up by element. */
export interface TooltipSources {
	bar: (el: HTMLElement) => BarInfo | undefined;
	day: (el: HTMLElement) => CalendarDay | undefined;
}

/** The stylesheet decides when a calendar is narrow and says so in `--lc-narrow`. */
function isNarrow(el: HTMLElement): boolean {
	return getComputedStyle(el).getPropertyValue("--lc-narrow").trim() === "1";
}

export class Tooltip {
	private el: HTMLElement;
	private attached = false;
	private visible = false;

	constructor(parentEl: HTMLElement) {
		this.el = parentEl.createDiv({ cls: "linear-calendar-tooltip lc-hidden" });
	}

	/** Bars show their item; day cells show their date, only while the calendar is narrow and most lack a label. */
	attach(container: HTMLElement, sources: TooltipSources): void {
		if (this.attached) return;
		this.attached = true;

		container.addEventListener("mouseenter", (evt) => {
			const target = evt.target as HTMLElement;
			const barInfo = sources.bar(target);
			if (barInfo) {
				this.show(barInfo, evt);
				return;
			}
			const day = sources.day(target);
			if (day !== undefined && isNarrow(target)) this.showText(formatDayLabel(day), evt);
		}, true);

		container.addEventListener("mousemove", (evt) => {
			const target = evt.target as HTMLElement;
			if (!target.closest(".calendar-bar, .lc-day-cell")) return;
			if (this.visible) {
				this.reposition(evt);
			}
		}, true);

		container.addEventListener("mouseleave", (evt) => {
			const target = evt.target as HTMLElement;
			if (!target.matches(".calendar-bar, .lc-day-cell")) return;
			const related = evt.relatedTarget as HTMLElement | null;
			if (related && target.contains(related)) return;
			this.hide();
		}, true);
	}

	private show(barInfo: BarInfo, evt: MouseEvent): void {
		const { item, hue } = barInfo;

		this.el.empty();
		const { title, dates, tagLabels, ageLabel, description } = describeItem(item);
		this.el.createDiv({ cls: "tooltip-title", text: title });

		const metaRow = this.el.createDiv({ cls: "tooltip-meta" });
		metaRow.createSpan({ cls: "tooltip-dates", text: dates });
		for (const label of tagLabels) {
			const chip = metaRow.createSpan({ cls: "tooltip-tag-chip" });
			const dot = chip.createSpan({ cls: "tooltip-tag-dot" });
			dot.style.setProperty("--lc-hue", hueColour(hue));
			chip.createSpan({ text: label });
		}

		if (ageLabel) metaRow.createSpan({ cls: "tooltip-age", text: ageLabel });

		if (description) this.el.createDiv({ cls: "tooltip-description", text: description });

		this.visible = true;
		this.el.removeClass("lc-hidden");
		this.reposition(evt);
	}

	private reposition(evt: MouseEvent): void {
		const parentRect = this.el.parentElement!.getBoundingClientRect();
		const tooltipH = this.el.offsetHeight;
		const tooltipW = this.el.offsetWidth;

		let top = evt.clientY - parentRect.top - tooltipH - 10;
		let left = evt.clientX - parentRect.left + 12;

		// Flip below cursor if too close to top
		if (top < 0) {
			top = evt.clientY - parentRect.top + 14;
		}

		// Clamp horizontally
		const maxLeft = parentRect.width - tooltipW;
		if (left > maxLeft) left = evt.clientX - parentRect.left - tooltipW - 12;
		if (left < 0) left = 0;

		this.el.style.top = `${top}px`;
		this.el.style.left = `${left}px`;
	}

	showForChip(name: string, evt: MouseEvent): void {
		this.showText(name, evt);
	}

	private showText(text: string, evt: MouseEvent): void {
		this.el.empty();
		this.el.createDiv({ cls: "tooltip-title", text });
		this.visible = true;
		this.el.removeClass("lc-hidden");
		this.reposition(evt);
	}

	hide(): void {
		this.visible = false;
		this.el.addClass("lc-hidden");
	}

	cleanup(): void {
		this.el.remove();
	}
}
