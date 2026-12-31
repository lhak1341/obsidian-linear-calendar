/** What the calendar view persists across reloads, on desktop and phone (`getState`/`setState`). */
export type ViewState = {
	year: number;
	/** Category keys. An array, since the payload is saved as JSON, which has no set. */
	hiddenCategories: string[];
	rowHeight: number;
};

/** A year outside these is a corrupt payload, not one a user paged to. */
const MIN_YEAR = 1000;
const MAX_YEAR = 9999;
export const MAX_ROW_HEIGHT = 100;

/** An invalid or missing field takes its `fallback` value, so one bad field never loses the rest. */
export function restoreViewState(raw: unknown, fallback: ViewState): ViewState {
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return fallback;
	const s = raw as Partial<Record<keyof ViewState, unknown>>;

	return {
		year: typeof s.year === "number" && Number.isInteger(s.year) && s.year >= MIN_YEAR && s.year <= MAX_YEAR
			? s.year
			: fallback.year,
		hiddenCategories: Array.isArray(s.hiddenCategories)
			? s.hiddenCategories.filter((c): c is string => typeof c === "string")
			: fallback.hiddenCategories,
		rowHeight: typeof s.rowHeight === "number" && Number.isFinite(s.rowHeight)
			? Math.min(MAX_ROW_HEIGHT, Math.max(0, s.rowHeight))
			: fallback.rowHeight,
	};
}
