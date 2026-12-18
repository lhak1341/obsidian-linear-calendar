import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./constants";
import { settingsFromSaved } from "./savedSettings";
import { FILENAME_TITLE, readControl, readProperty, writeControl, writeProperty } from "./settingControls";

const fresh = () => settingsFromSaved({});

describe("control keys", () => {
	it("reads and writes a top-level setting by its own name", () => {
		const s = fresh();
		writeControl(s, "alignMode", "weekday");
		expect(s.alignMode).toBe("weekday");
		expect(readControl(s, "alignMode")).toBe("weekday");
		writeControl(s, "japaneseWeekdayLabels", true);
		expect(readControl(s, "japaneseWeekdayLabels")).toBe(true);
	});

	it("stores folder, template and custom font text trimmed", () => {
		const s = fresh();
		writeControl(s, "newEventFolder", "  Events ");
		writeControl(s, "newEventTemplate", " Templates/Event.md\n");
		writeControl(s, "fontBodyCustom", "  Iosevka ");
		expect([s.newEventFolder, s.newEventTemplate, s.fontBodyCustom]).toEqual(["Events", "Templates/Event.md", "Iosevka"]);
	});

	it("routes barLabel to defaultMapping.titleProp: the file name, or back to the title property", () => {
		const s = fresh();
		s.defaultMapping.titleProp = "name";
		expect(readControl(s, "barLabel")).toBe("property");
		writeControl(s, "barLabel", "file");
		expect(s.defaultMapping.titleProp).toBe(FILENAME_TITLE);
		expect(readControl(s, "barLabel")).toBe("file");
		writeControl(s, "barLabel", "property");
		expect(s.defaultMapping.titleProp).toBe("title");
		expect(Object.keys(s)).not.toContain("barLabel");
	});

	it("throws on a key no row has, so a typo cannot read undefined or write a stray key", () => {
		const s = fresh();
		expect(() => readControl(s, "alignmode")).toThrow(/unknown settings control "alignmode"/);
		expect(() => writeControl(s, "colorMap", {})).toThrow(/unknown settings control/);
		expect(s.colorMap).toEqual({});
	});

	it("never writes into DEFAULT_SETTINGS", () => {
		writeControl(fresh(), "barLabel", "property");
		expect(DEFAULT_SETTINGS.defaultMapping.titleProp).toBe(FILENAME_TITLE);
	});
});

describe("property rows", () => {
	it("saves the typed key trimmed, or the row's default when emptied", () => {
		const s = fresh();
		writeProperty(s, "startDateProp", "  begins ");
		expect(s.defaultMapping.startDateProp).toBe("begins");
		writeProperty(s, "startDateProp", "   ");
		expect(s.defaultMapping.startDateProp).toBe("datestart");
	});

	it("lets the description be emptied, which hides the tooltip line", () => {
		const s = fresh();
		writeProperty(s, "descriptionProp", "summary");
		writeProperty(s, "descriptionProp", "");
		expect(s.defaultMapping.descriptionProp).toBe("");
	});

	it("shows the label property blank while the label is the file name", () => {
		const s = fresh();
		expect(readProperty(s, "titleProp")).toBe("");
		writeProperty(s, "titleProp", "");
		expect(s.defaultMapping.titleProp).toBe("title");
		expect(readProperty(s, "titleProp")).toBe("title");
	});
});
