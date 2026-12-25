/**
 * Obsidian's DOM helpers (`createDiv`, `addClass`, `activeDocument`, …), which happy-dom lacks.
 *
 * `vitest.config.ts` runs this before every test file (`setupFiles`); it acts only in one that asks
 * for a DOM with `// @vitest-environment happy-dom`. It holds no calendar code, so a sibling plugin
 * can copy it. Add a helper here when code under test starts calling one, never in a single test.
 */

/** Only what callers pass; anything else in `DomElementInfo` is ignored, so extend this first. */
function build(tag: string, options: DomElementInfo | string = {}): HTMLElement {
	const { cls, text, attr = {}, type } = typeof options === "string" ? { cls: options } as DomElementInfo : options;
	const el = document.createElement(tag);
	el.classList.add(...[cls ?? []].flat().flatMap((c) => c.split(/\s+/)).filter(Boolean));
	if (text !== undefined) el.append(text);
	if (type !== undefined) el.setAttribute("type", type);
	for (const [name, value] of Object.entries(attr)) el.setAttr(name, value);
	return el;
}

if (typeof document !== "undefined") {
	const add = (parent: Node, tag: string, options?: DomElementInfo | string) => parent.appendChild(build(tag, options));

	Object.assign(Node.prototype, {
		createEl(this: Node, tag: string, o?: DomElementInfo | string) { return add(this, tag, o); },
		createDiv(this: Node, o?: DomElementInfo | string) { return add(this, "div", o); },
		createSpan(this: Node, o?: DomElementInfo | string) { return add(this, "span", o); },
		empty(this: Node) { while (this.firstChild) this.removeChild(this.firstChild); },
	});

	Object.assign(Element.prototype, {
		setText(this: Element, text: string) { this.textContent = text; },
		addClass(this: Element, ...classes: string[]) { this.classList.add(...classes); },
		removeClass(this: Element, ...classes: string[]) { this.classList.remove(...classes); },
		toggleClass(this: Element, cls: string, on: boolean) { this.classList.toggle(cls, on); },
		hasClass(this: Element, cls: string) { return this.classList.contains(cls); },
		setAttr(this: Element, name: string, value: string | number | boolean | null) {
			if (value === null) this.removeAttribute(name);
			else this.setAttribute(name, String(value));
		},
	});

	Object.assign(globalThis, {
		activeDocument: document,
		createDiv: (o?: DomElementInfo | string) => build("div", o),
	});
}
