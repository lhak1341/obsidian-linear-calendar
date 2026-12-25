import { beforeEach, describe, expect, it } from "vitest";
import { iconRegistry } from "../test/obsidian-stub";
import { getLucideIconTags, lucideIconNames, resolveLucideIconId } from "./lucide-icons";

beforeEach(() => {
	iconRegistry.listed = ["lucide-flask-conical", "lucide-plane", "lucide-grid-2x-2", "dice", "other-plugin-logo"];
	iconRegistry.undrawable = new Set();
});

describe("resolveLucideIconId", () => {
	it("answers the prefixed id of a Lucide icon Obsidian has", () => {
		expect(resolveLucideIconId("plane")).toBe("lucide-plane");
	});

	it("answers an icon that is not Lucide's under its own id", () => {
		expect(resolveLucideIconId("dice")).toBe("dice");
	});

	it("falls back to the next name when Obsidian lacks the first", () => {
		expect(resolveLucideIconId("mosque", "plane")).toBe("lucide-plane");
	});

	it("skips a missing or empty name", () => {
		expect(resolveLucideIconId(undefined, "", "plane")).toBe("lucide-plane");
	});

	it("answers null when Obsidian knows none of the names", () => {
		expect(resolveLucideIconId("mosque", "zz-nope")).toBeNull();
		expect(resolveLucideIconId(undefined)).toBeNull();
	});
});

describe("lucideIconNames", () => {
	it("lists the Lucide icons Obsidian has, bare and in its spelling, without other plugins' icons", () => {
		expect(lucideIconNames()).toEqual(["flask-conical", "plane", "grid-2x-2"]);
	});

	it("leaves out an id another plugin registered under Lucide's prefix, which Obsidian lists but cannot draw", () => {
		iconRegistry.listed.push("lucide-fake");
		iconRegistry.undrawable.add("lucide-fake");
		expect(lucideIconNames()).not.toContain("fake");
	});
});

describe("getLucideIconTags", () => {
	it("gives the search words that let \"chem\" find flask-conical", () => {
		expect(getLucideIconTags("flask-conical").some((tag) => tag.includes("chem"))).toBe(true);
	});

	it("gives none for a name Lucide does not tag", () => {
		expect(getLucideIconTags("grid-2x-2")).toEqual([]);
	});
});
