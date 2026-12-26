import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { TFile } from "obsidian";
import type { App, Component } from "obsidian";
import { DailyNotes } from "./DailyNotes";
import { day } from "../test/day";

const note = Object.assign(new TFile(), { path: "Journal/260305.md" });

function fakeApi() {
	return {
		getDailyNote: vi.fn((iso: string) => (iso === "2026-03-05" ? note : null)),
		getOrCreateDailyNote: vi.fn(async (_iso: string): Promise<TFile | null> => note),
	};
}

/** An app where calendar-notes can come and go: `plugins` is Obsidian's map of loaded plugins. */
function makeEnv(calendarNotes?: { api?: ReturnType<typeof fakeApi> | null }) {
	const plugins: Record<string, unknown> = { "obsidian-calendar-notes": calendarNotes };
	const handlers: Record<string, (() => void)[]> = {};
	const unload: (() => void)[] = [];
	const app = {
		plugins: { plugins },
		workspace: { on: (name: string, cb: () => void) => { (handlers[name] ??= []).push(cb); return {}; } },
	} as unknown as App;
	const owner = { registerEvent: () => {}, register: (cb: () => void) => { unload.push(cb); } } as unknown as Component;
	return {
		notes: new DailyNotes(app, owner),
		plugins,
		changed: () => { for (const cb of handlers["calendar-notes:changed"] ?? []) cb(); },
		unload: () => { for (const cb of unload) cb(); },
	};
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("DailyNotes", () => {
	it("finds a day's note through calendar-notes", () => {
		const { notes } = makeEnv({ api: fakeApi() });
		expect(notes.get(day("2026-03-05"))).toBe(note);
		expect(notes.get(day("2026-03-06"))).toBeUndefined();
	});

	it("creates a day's note through calendar-notes", async () => {
		const api = fakeApi();
		const { notes } = makeEnv({ api });
		expect(await notes.create(day("2026-03-06"))).toBe(note);
		expect(api.getOrCreateDailyNote.mock.calls).toEqual([["2026-03-06"]]);
	});

	it.each([
		["not installed", undefined],
		["unloaded", { api: null }],
		["a version without an api", {}],
	])("has no notes and creates none when calendar-notes is %s", async (_state, plugin) => {
		const { notes } = makeEnv(plugin);
		expect(notes.canCreate()).toBe(false);
		expect(notes.get(day("2026-03-05"))).toBeUndefined();
		await expect(notes.create(day("2026-03-05"))).rejects.toThrow("not running");
	});

	it("picks up calendar-notes when it loads later or is reloaded", () => {
		const { notes, plugins } = makeEnv();
		plugins["obsidian-calendar-notes"] = { api: fakeApi() };
		expect(notes.canCreate()).toBe(true);
		expect(notes.get(day("2026-03-05"))).toBe(note);

		const reloaded = fakeApi();
		plugins["obsidian-calendar-notes"] = { api: reloaded };
		notes.get(day("2026-03-05"));
		expect(reloaded.getDailyNote).toHaveBeenCalledTimes(1);
	});
});

describe("DailyNotes.onChange", () => {
	it("fires once, debounced, for a burst of changes", () => {
		const env = makeEnv();
		const cb = vi.fn();
		env.notes.onChange(cb);
		env.changed();
		env.changed();
		expect(cb).not.toHaveBeenCalled();
		vi.advanceTimersByTime(300);
		expect(cb).toHaveBeenCalledTimes(1);
	});

	it("stops calling after unsubscribe", () => {
		const env = makeEnv();
		const cb = vi.fn();
		env.notes.onChange(cb)();
		env.changed();
		vi.advanceTimersByTime(300);
		expect(cb).not.toHaveBeenCalled();
	});

	it("drops a pending call when the plugin unloads", () => {
		const env = makeEnv();
		const cb = vi.fn();
		env.notes.onChange(cb);
		env.changed();
		env.unload();
		vi.advanceTimersByTime(300);
		expect(cb).not.toHaveBeenCalled();
	});
});
