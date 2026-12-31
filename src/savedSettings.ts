import { parseFontRoleSettings } from "@lhak/style/obsidian-helpers/font-roles";
import { DEFAULT_SETTINGS } from "./constants";
import type { PluginSettings, TagHue } from "./types";
import { tagHueFromSaved } from "./utils/colorUtils";

/**
 * Reads data an older version saved, too. The font-role helper takes the old `"plugin"` choice
 * as `"default"`; both meant "follow the theme". A tag colour no hue can stand for is dropped, so
 * the tag takes an automatic hue (see `tagHueFromSaved`). Nested maps are fresh copies, so editing
 * them never reaches `DEFAULT_SETTINGS`. Only keys `DEFAULT_SETTINGS` has are kept, so an old
 * version's leftovers leave `data.json` at the next save.
 */
export function settingsFromSaved(saved: unknown): PluginSettings {
	const all = (typeof saved === "object" && saved !== null ? saved : {}) as Record<string, unknown>;
	const data = Object.fromEntries(Object.keys(DEFAULT_SETTINGS).filter((k) => k in all).map((k) => [k, all[k]])) as Partial<PluginSettings>;
	return {
		...DEFAULT_SETTINGS,
		...data,
		defaultMapping: { ...DEFAULT_SETTINGS.defaultMapping, ...data.defaultMapping },
		colorMap: huesFromSaved(data.colorMap),
		iconMap: { ...data.iconMap },
		...parseFontRoleSettings(data),
	};
}

export interface SavedDataStore {
	loadData(): Promise<unknown>;
	saveData(data: unknown): Promise<void>;
}

/** Writes the settings back when a saved tag colour was not yet a hue name, so the hex-to-hue migration runs once. */
export async function loadSettingsFrom(store: SavedDataStore): Promise<PluginSettings> {
	const saved = await store.loadData();
	const settings = settingsFromSaved(saved);
	if (!sameColours(savedColorMap(saved), settings.colorMap)) await store.saveData(settings);
	return settings;
}

function huesFromSaved(saved: Record<string, unknown> | undefined): Record<string, TagHue> {
	const hues: Record<string, TagHue> = {};
	for (const [tag, colour] of Object.entries(saved ?? {})) {
		const hue = tagHueFromSaved(colour);
		if (hue) hues[tag] = hue;
	}
	return hues;
}

function savedColorMap(saved: unknown): Record<string, unknown> {
	const colorMap = typeof saved === "object" && saved !== null ? (saved as { colorMap?: unknown }).colorMap : undefined;
	return typeof colorMap === "object" && colorMap !== null ? (colorMap as Record<string, unknown>) : {};
}

function sameColours(saved: Record<string, unknown>, hues: Record<string, TagHue>): boolean {
	const tags = Object.keys(saved);
	return tags.length === Object.keys(hues).length && tags.every((tag) => saved[tag] === hues[tag]);
}
