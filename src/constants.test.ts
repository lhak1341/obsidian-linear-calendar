import { expect, it } from "vitest";
import { HUES } from "../vendor/lhak-style/dist/tokens/contract.js";
import { HUE_ORDER } from "./constants";

it("assigns automatic hues in the order of @lhak/style's token contract", () => {
	expect(HUE_ORDER).toEqual(HUES);
});
