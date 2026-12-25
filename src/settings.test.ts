// @vitest-environment happy-dom
import { expect, it } from "vitest";
import type { App } from "obsidian";
import type LinearCalendarPlugin from "./main";
import { settingsFromSaved } from "./savedSettings";
import { readControl } from "./settingControls";
import { LinearCalendarSettingTab } from "./settings";

/** Every `control.key` in a definition tree, whatever groups it is nested in. */
function controlKeys(definition: unknown): string[] {
	if (Array.isArray(definition)) return definition.flatMap(controlKeys);
	if (typeof definition !== "object" || definition === null) return [];
	const { control, items } = definition as { control?: { key: string }; items?: unknown };
	return [...(control ? [control.key] : []), ...controlKeys(items)];
}

it("declares only controls whose key readControl accepts", () => {
	const settings = settingsFromSaved({});
	const tab = new LinearCalendarSettingTab({} as App, { settings } as LinearCalendarPlugin);
	const keys = controlKeys(tab.getSettingDefinitions());
	// One from a plain row, one from the shared font rows: the walk reaches both.
	expect(keys).toEqual(expect.arrayContaining(["alignMode", "fontHeading"]));
	const rejected = keys.filter((key) => {
		try {
			readControl(settings, key);
			return false;
		} catch {
			return true;
		}
	});
	expect(rejected).toEqual([]);
});
