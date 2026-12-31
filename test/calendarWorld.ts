import { vi } from "vitest";
import { TFile, type App } from "obsidian";
import { day } from "./day";
import { fakeEventNotes } from "./fakeEventNotes";
import type { DailyNotes } from "../src/DailyNotes";
import { SettingsChanges } from "../src/SettingsChanges";
import { settingsFromSaved } from "../src/savedSettings";
import type { CalendarItem } from "../src/types";
import { formatISODate, type CalendarDay } from "../src/utils/calendarDay";
import type { CalendarDeps } from "../src/view/CalendarRenderer";

/** The fakes a calendar host is opened on, and what the view tests share for finding and pressing things. */

export function item(title: string, start: string, end = start, extra: { kind?: "event" | "reminder"; tags?: string[]; filePath?: string } = {}): CalendarItem {
	return { kind: "event", title, filePath: `Events/${title}.md`, dateStart: day(start), dateEnd: day(end), ...extra };
}

/** A thing the calendar subscribes to, with its trigger. */
function changeSource() {
	const subscribers = new Set<() => void>();
	return {
		onChange: (cb: () => void) => {
			subscribers.add(cb);
			return () => { subscribers.delete(cb); };
		},
		fire: () => { for (const cb of [...subscribers]) cb(); },
	};
}

export function setup(items: CalendarItem[], dailyNotes: Record<string, string> = {}) {
	const vault = { items, dailyNotes, canCreateDailyNotes: true };
	const itemChanges = changeSource();
	const dailyChanges = changeSource();
	const settingsChanges = new SettingsChanges();
	const settings = settingsFromSaved({ newEventFolder: "Events" });
	const openLinkText = vi.fn(async (_path: string, _source: string, _newTab: boolean) => {});
	const eventNotes = fakeEventNotes();
	const createDailyNote = vi.fn(async (at: CalendarDay): Promise<TFile | null> => Object.assign(new TFile(), { path: `Daily/${formatISODate(at)}.md` }));
	const dailyNoteAt = (at: CalendarDay) => {
		const path = vault.dailyNotes[formatISODate(at)];
		return path ? Object.assign(new TFile(), { path }) : undefined;
	};
	const deps: CalendarDeps = {
		app: { workspace: { openLinkText }, vault: { getAbstractFileByPath: () => null } } as unknown as App,
		source: {
			items: (first, last) => vault.items.filter((i) => i.dateEnd >= first && i.dateStart <= last),
			onChange: itemChanges.onChange,
		},
		dailyNotes: { canCreate: () => vault.canCreateDailyNotes, get: dailyNoteAt, create: createDailyNote, onChange: dailyChanges.onChange } as unknown as DailyNotes,
		eventNotes,
		getSettings: () => settings,
		settingsChanges,
	};
	return { vault, deps, settings, openLinkText, eventNotes, createDailyNote, itemChanges, dailyChanges, settingsChanges };
}

export const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
export const the = (what: string, found: HTMLElement | undefined): HTMLElement => {
	if (!found) throw new Error(`not on the calendar: ${what}`);
	return found;
};

export const mouse = (target: EventTarget, type: string, init: MouseEventInit = {}) =>
	target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));
