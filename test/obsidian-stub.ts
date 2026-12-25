/**
 * Runtime stand-in for the `obsidian` package under vitest.
 *
 * The real `obsidian` npm package ships types only (`obsidian.d.ts`, no entry
 * point), so any `src` file importing it is unresolvable at test time. The
 * `resolve.alias` in `vitest.config.ts` points `obsidian` here instead, which
 * is what makes pure logic inside Obsidian-coupled files testable.
 *
 * Only runtime values need to live here — types come from the real `.d.ts` at
 * typecheck time. Add a symbol when a file under test starts importing it.
 */
import moment from "moment";

export { moment };

/** Matches Obsidian's own behaviour: collapse duplicate slashes, trim leading/trailing ones. */
export function normalizePath(path: string): string {
	return path.replace(/([\\/])+/g, "/").replace(/(^\/+|\/+$)/g, "") || "/";
}

export class TAbstractFile {
	path = "";
	name = "";
	parent: TFolder | null = null;
}

export class TFile extends TAbstractFile {
	basename = "";
	extension = "";
}

export class TFolder extends TAbstractFile {
	children: TAbstractFile[] = [];
}

export class Vault {
	/** Matches Obsidian's: calls `cb` on `root` and every descendant. */
	static recurseChildren(root: TFolder, cb: (file: TAbstractFile) => unknown): void {
		cb(root);
		for (const child of root.children) {
			if (child instanceof TFolder) Vault.recurseChildren(child, cb);
			else cb(child);
		}
	}
}

export class Notice {
	constructor(public message: string) {}
	hide(): void {}
}

export interface Debouncer<T extends unknown[], V> {
	(...args: T): void;
	cancel(): void;
	run(): V | void;
}

/** Matches Obsidian's `debounce(cb, timeout, resetTimer)`: trailing call, timer restarts on each call when `resetTimer`. */
export function debounce<T extends unknown[], V>(cb: (...args: T) => V, timeout = 0, resetTimer = false): Debouncer<T, V> {
	let timer: ReturnType<typeof setTimeout> | null = null;
	let lastArgs: T | null = null;
	const fire = () => {
		timer = null;
		const args = lastArgs!;
		lastArgs = null;
		cb(...args);
	};
	const debounced = ((...args: T) => {
		lastArgs = args;
		if (timer !== null && !resetTimer) return;
		if (timer !== null) clearTimeout(timer);
		timer = setTimeout(fire, timeout);
	}) as Debouncer<T, V>;
	debounced.cancel = () => {
		if (timer !== null) clearTimeout(timer);
		timer = null;
		lastArgs = null;
	};
	debounced.run = () => {
		if (timer === null) return;
		clearTimeout(timer);
		fire();
	};
	return debounced;
}

/** The icon registry a test fills: ids Obsidian lists, and those among them it cannot draw. */
export const iconRegistry = { listed: [] as string[], undrawable: new Set<string>() };

export function getIconIds(): string[] {
	return [...iconRegistry.listed];
}

/** As probed in Obsidian 1.16.2: a Lucide icon answers to its prefixed or bare name, any other to its exact id, else null. */
export function getIcon(id: string): object | null {
	const drawable = (key: string) => iconRegistry.listed.includes(key) && !iconRegistry.undrawable.has(key);
	return drawable(id) || drawable(`lucide-${id}`) ? {} : null;
}

/** Draws a stand-in for the icon; nothing for an id the registry cannot draw. */
export function setIcon(el: HTMLElement, id: string): void {
	el.empty();
	if (getIcon(id)) el.createSpan({ cls: "svg-icon", attr: { "data-icon": id } });
}

/** Matches Obsidian's: every tag of a note, frontmatter's too, each with its `#`. */
export function getAllTags(cache: { tags?: { tag: string }[]; frontmatter?: { tags?: string[] } }): string[] {
	return [...(cache.tags ?? []).map(({ tag }) => tag), ...(cache.frontmatter?.tags ?? []).map((tag) => `#${tag}`)];
}

/** The device a test pretends to be; a test that changes it resets it. */
export const Platform = { isMobile: false, isPhone: false, isTablet: false };

export class MenuItem {
	title = "";
	setTitle(title: string): this { this.title = title; return this; }
	setIcon(_id: string): this { return this; }
	onClick(_action: () => unknown): this { return this; }
}

export class Menu {
	/** The menu last shown, for a test to read; Obsidian's may be native, with no DOM either. */
	static shown: Menu | null = null;
	items: MenuItem[] = [];
	addItem(build: (item: MenuItem) => unknown): this {
		const item = new MenuItem();
		build(item);
		this.items.push(item);
		return this;
	}
	addSeparator(): this { return this; }
	showAtMouseEvent(_evt: MouseEvent): this { Menu.shown = this; return this; }
}

/** An `ItemView` whose `contentEl` the test attaches; listeners live as long as their elements. */
export class ItemView {
	app: unknown;
	contentEl = createDiv();
	constructor(public leaf: { app?: unknown }) { this.app = leaf.app; }
	registerDomEvent(el: HTMLElement, type: string, cb: (evt: Event) => unknown): void { el.addEventListener(type, cb); }
	async setState(_state: unknown, _result: unknown): Promise<void> {}
}

/** Open means its content is in the document. */
export class Modal {
	modalEl = createDiv();
	titleEl = this.modalEl.createDiv();
	contentEl = this.modalEl.createDiv();
	constructor(public app: unknown) {}
	setTitle(title: string): this { this.titleEl.setText(title); return this; }
	open(): void {
		document.body.append(this.modalEl);
		this.onOpen();
	}
	close(): void {
		this.modalEl.remove();
		this.onClose();
	}
	onOpen(): void {}
	onClose(): void {}
}

export class PluginSettingTab {
	containerEl = createDiv();
	constructor(public app: unknown, public plugin: unknown) {}
}

/** Fills no suggestions: a test types the whole value. */
export class AbstractInputSuggest<T> {
	limit = 100;
	constructor(public app: unknown, private textInputEl: HTMLInputElement) {}
	setValue(value: string): void { this.textInputEl.value = value; }
	close(): void {}
}

/** A form control: `setValue` shows a value, and only the user's `event` on the element reports one. */
class ValueComponent<E extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> {
	constructor(protected el: E, private event: "input" | "change") {}
	setValue(value: string): this { this.el.value = value; return this; }
	setDisabled(disabled: boolean): this { this.el.disabled = disabled; return this; }
	onChange(cb: (value: string) => unknown): this {
		this.el.addEventListener(this.event, () => cb(this.el.value));
		return this;
	}
}

class TextComponent<E extends HTMLInputElement | HTMLTextAreaElement> extends ValueComponent<E> {
	constructor(public inputEl: E) { super(inputEl, "input"); }
	setPlaceholder(placeholder: string): this { this.inputEl.placeholder = placeholder; return this; }
}

class DropdownComponent extends ValueComponent<HTMLSelectElement> {
	constructor(public selectEl: HTMLSelectElement) { super(selectEl, "change"); }
	addOption(value: string, text: string): this {
		this.selectEl.createEl("option", { text, attr: { value } });
		return this;
	}
}

/** Obsidian's toggle is a div it flips itself; a checkbox gives a test the same click. */
class ToggleComponent {
	constructor(public toggleEl: HTMLInputElement) {}
	setValue(on: boolean): this { this.toggleEl.checked = on; return this; }
	onChange(cb: (on: boolean) => unknown): this {
		this.toggleEl.addEventListener("change", () => cb(this.toggleEl.checked));
		return this;
	}
}

class ButtonComponent {
	constructor(public buttonEl: HTMLButtonElement) {}
	setButtonText(text: string): this { this.buttonEl.setText(text); return this; }
	setCta(): this { return this; }
	onClick(cb: () => unknown): this { this.buttonEl.addEventListener("click", () => cb()); return this; }
}

/** One labelled row; the class names are Obsidian's, so a test can find a control by its row's name. */
export class Setting {
	settingEl: HTMLElement;
	nameEl: HTMLElement;
	descEl: HTMLElement;
	controlEl: HTMLElement;
	constructor(parent: HTMLElement) {
		this.settingEl = parent.createDiv({ cls: "setting-item" });
		this.nameEl = this.settingEl.createDiv({ cls: "setting-item-name" });
		this.descEl = this.settingEl.createDiv({ cls: "setting-item-description" });
		this.controlEl = this.settingEl.createDiv({ cls: "setting-item-control" });
	}
	setName(name: string): this { this.nameEl.setText(name); return this; }
	setDesc(desc: string): this { this.descEl.setText(desc); return this; }
	setClass(cls: string): this { this.settingEl.addClass(cls); return this; }
	then(cb: (setting: this) => unknown): this { cb(this); return this; }
	addText(cb: (c: TextComponent<HTMLInputElement>) => unknown): this {
		cb(new TextComponent(this.controlEl.createEl("input", { type: "text" })));
		return this;
	}
	addTextArea(cb: (c: TextComponent<HTMLTextAreaElement>) => unknown): this {
		cb(new TextComponent(this.controlEl.createEl("textarea")));
		return this;
	}
	addDropdown(cb: (c: DropdownComponent) => unknown): this {
		cb(new DropdownComponent(this.controlEl.createEl("select")));
		return this;
	}
	addToggle(cb: (c: ToggleComponent) => unknown): this {
		cb(new ToggleComponent(this.controlEl.createEl("input", { type: "checkbox" })));
		return this;
	}
	addButton(cb: (c: ButtonComponent) => unknown): this {
		cb(new ButtonComponent(this.controlEl.createEl("button")));
		return this;
	}
}
