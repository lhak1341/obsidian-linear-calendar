import { App, setIcon } from "obsidian";
import { IconSuggest } from "@lhak/style/obsidian-helpers";
import { getLucideIconTags, lucideIconNames, resolveLucideIconId } from "./lucide-icons";

interface IconFieldOptions {
	initialValue?: string;
	placeholder?: string;
	/** Fires on every keystroke and suggestion pick — value may still be in flux. */
	onPreview?: (value: string) => void;
	/** Fires on blur — value is settled. */
	onCommit?: (value: string) => void;
}

/** Icon text input + live preview + Lucide autocomplete, wired as one widget. */
export class IconField {
	readonly inputEl: HTMLInputElement;
	private readonly previewEl: HTMLSpanElement;

	constructor(app: App, parentEl: HTMLElement, options: IconFieldOptions = {}) {
		const wrap = parentEl.createSpan({ cls: "lc-icon-input-wrap" });
		this.inputEl = wrap.createEl("input", {
			cls: "lc-icon-input",
			attr: { type: "text", placeholder: options.placeholder ?? "Icon name", value: options.initialValue ?? "" },
		});
		this.previewEl = wrap.createSpan({ cls: "lc-icon-preview" });
		this.drawPreview(options.initialValue);

		// The shared picker, limited to Lucide (its default offers every registered icon) and searchable by tag.
		new IconSuggest(app, this.inputEl, { names: lucideIconNames, tags: getLucideIconTags });

		this.inputEl.addEventListener("input", () => {
			const value = this.inputEl.value.trim();
			this.drawPreview(value);
			options.onPreview?.(value);
		});
		this.inputEl.addEventListener("change", () => {
			options.onCommit?.(this.inputEl.value.trim());
		});
	}

	/** Empty for a name Obsidian lacks; the typed value is kept as it is. */
	private drawPreview(name: string | undefined): void {
		this.previewEl.empty();
		const iconId = resolveLucideIconId(name);
		if (iconId) setIcon(this.previewEl, iconId);
	}
}
