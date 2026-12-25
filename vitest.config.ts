import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			// The `obsidian` package is types-only, so src files that import it are
			// otherwise unresolvable under vitest. See test/obsidian-stub.ts.
			obsidian: fileURLToPath(new URL("./test/obsidian-stub.ts", import.meta.url)),
		},
	},
	test: {
		include: ["src/**/*.test.ts"],
		// Obsidian's DOM helpers, for the test files that ask for happy-dom.
		setupFiles: ["test/obsidian-dom.ts"],
		// The style package's helpers import `obsidian`, which only the alias above resolves, so vitest must transform them.
		server: { deps: { inline: [/@lhak\/style/] } },
		coverage: { exclude: ["test/**"] },
	},
});
