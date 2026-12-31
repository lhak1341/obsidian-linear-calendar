import { describe, it, expect } from "vitest";
import { datePrefix, fileBaseName, freePath, isEventNotePath, newNotePath, hasDatePrefix, stripDatePrefix, eventNoteConfig } from "./eventNotePath";
import { day } from "../../test/day";

const cfg = { folder: "Events", format: "YYYY-MM-DD" };
const d = day("2026-03-01");

describe("datePrefix", () => {
	it("formats per cfg.format", () => {
		expect(datePrefix(d, { ...cfg, format: "YYYYMMDD" })).toBe("20260301");
	});
	it("defaults to YYYY-MM-DD when format is empty", () => {
		expect(datePrefix(d, { ...cfg, format: "" })).toBe("2026-03-01");
	});
});

describe("fileBaseName", () => {
	it("joins prefix and title", () => expect(fileBaseName(d, "Talk", cfg)).toBe("2026-03-01 Talk"));
	it("trims the title", () => expect(fileBaseName(d, "  Talk  ", cfg)).toBe("2026-03-01 Talk"));
	it("replaces filename-hostile characters with -", () =>
		expect(fileBaseName(d, 'a/b:c*d?e"f<g>h|i\\j', cfg)).toBe("2026-03-01 a-b-c-d-e-f-g-h-i-j"));
	it("falls back to Untitled for blank or missing title", () => {
		expect(fileBaseName(d, "   ", cfg)).toBe("2026-03-01 Untitled");
		expect(fileBaseName(d, undefined, cfg)).toBe("2026-03-01 Untitled");
	});
});

describe("isEventNotePath", () => {
	it("matches a note directly in the folder", () => expect(isEventNotePath("Events/Talk.md", cfg)).toBe(true));
	it("ignores a trailing slash in the setting", () =>
		expect(isEventNotePath("Events/Talk.md", { ...cfg, folder: "Events/" })).toBe(true));
	it("rejects subfolders and siblings", () => {
		expect(isEventNotePath("Events/Sub/Talk.md", cfg)).toBe(false);
		expect(isEventNotePath("Other/Talk.md", cfg)).toBe(false);
		expect(isEventNotePath("Talk.md", cfg)).toBe(false);
	});
	it("takes only the last path segment as the file", () =>
		expect(isEventNotePath("A/Events/Talk.md", cfg)).toBe(false));
	it("treats an empty or / folder as the vault root", () => {
		expect(isEventNotePath("Talk.md", { ...cfg, folder: "" })).toBe(true);
		expect(isEventNotePath("Talk.md", { ...cfg, folder: "/" })).toBe(true);
		expect(isEventNotePath("Events/Talk.md", { ...cfg, folder: "" })).toBe(false);
	});
});

describe("hasDatePrefix / stripDatePrefix", () => {
	it("detects and strips the prefix", () => {
		expect(hasDatePrefix("2026-03-01 Talk", d, cfg)).toBe(true);
		expect(stripDatePrefix("2026-03-01 Talk", d, cfg)).toBe("Talk");
	});
	it("requires the space after the prefix", () => {
		expect(hasDatePrefix("2026-03-01Talk", d, cfg)).toBe(false);
		expect(stripDatePrefix("2026-03-01Talk", d, cfg)).toBe("2026-03-01Talk");
	});
	it("leaves names with a different date untouched", () =>
		expect(stripDatePrefix("2026-03-02 Talk", d, cfg)).toBe("2026-03-02 Talk"));
	it("strips only the leading prefix when the title starts with a date", () =>
		expect(stripDatePrefix("2026-03-01 2026-03-01 Talk", d, cfg)).toBe("2026-03-01 Talk"));
});

describe("eventNoteConfig", () => {
	it("maps settings fields", () =>
		expect(eventNoteConfig({ newEventFolder: "E", newEventDateFormat: "YY" })).toEqual({ folder: "E", format: "YY" }));
});

describe("freePath", () => {
	it("returns the plain path when it is free", () =>
		expect(freePath("Events/2026-03-01 Talk", "md", () => false)).toBe("Events/2026-03-01 Talk.md"));
	it("appends the first free counter", () => {
		const taken = new Set(["Events/Talk.md", "Events/Talk 1.md"]);
		expect(freePath("Events/Talk", "md", (p) => taken.has(p))).toBe("Events/Talk 2.md");
	});
	it("accepts the caller's own path even though it exists", () => {
		const taken = new Set(["Events/Talk.md"]);
		expect(freePath("Events/Talk", "md", (p) => taken.has(p), "Events/Talk.md")).toBe("Events/Talk.md");
	});
	it("keeps counting past the own path when something else holds the plain one", () => {
		const taken = new Set(["Events/Talk.md", "Events/Talk 1.md"]);
		expect(freePath("Events/Talk", "md", (p) => taken.has(p), "Events/Talk 1.md")).toBe("Events/Talk 1.md");
	});
});

describe("newNotePath", () => {
	it("names the note in the event folder, past a name that is taken", () => {
		const taken = new Set(["Events/2026-03-01 Talk.md"]);
		expect(newNotePath(d, "Talk", cfg, (p) => taken.has(p))).toBe("Events/2026-03-01 Talk 1.md");
	});
	it("puts it in the vault root when no folder is set", () =>
		expect(newNotePath(d, "Talk", { ...cfg, folder: "" }, () => false)).toBe("2026-03-01 Talk.md"));
});
