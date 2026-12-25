/** A frontmatter value as text: a string as it is, a number as its digits (YAML reads an unquoted `1984` as a number). Undefined for anything else. */
export function textValue(raw: unknown): string | undefined {
	if (typeof raw === "number") return String(raw);
	return typeof raw === "string" ? raw : undefined;
}

/** Coerces a raw frontmatter.tags value (array, single string/number, or absent) into a string[]. */
export function coerceTags(raw: unknown): string[] {
	if (Array.isArray(raw)) return (raw as unknown[]).map(String);
	return typeof raw === "string" || typeof raw === "number" ? [String(raw)] : [];
}

/**
 * Resolves the tags array to write for a note: strips any existing bare `linear-calendar`
 * gate tag or subtag, then puts the resolved calendar tag (trimmed `tag`, or the bare gate
 * tag when blank/omitted) at the front. `existingTags` accepts whatever shape frontmatter.tags
 * comes in as (array, single string/number, or absent).
 */
export function resolveCalendarTags(existingTags: unknown, tag: string | undefined): string[] {
	const calendarTag = tag?.trim() || "linear-calendar";
	const withoutGateTag = coerceTags(existingTags).filter(
		(t) => t !== "linear-calendar" && !t.startsWith("linear-calendar/"),
	);
	withoutGateTag.unshift(calendarTag);
	return withoutGateTag;
}
