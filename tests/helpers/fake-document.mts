class FakeChildList extends Array<FakeNode> {
  item(index: number): FakeNode | null { return this[index] ?? null; }
}

class FakeNode {
  parentNode: FakeElement | FakeFragment | null = null;
  readonly childNodes = new FakeChildList();
  isConnected = false;
  get nextSibling(): FakeNode | null {
    const parent = this.parentNode;
    return parent?.childNodes[parent.childNodes.indexOf(this) + 1] ?? null;
  }
  readonly ownerDocument = fakeDocument;

  contains(node: FakeNode | null): boolean {
    for (let current = node; current; current = current.parentNode ?? null) {
      if (current === this) return true;
    }
    return false;
  }

  remove(): void {
    this.parentNode?.removeChild(this);
  }
}

export class FakeText extends FakeNode {
  readonly nodeType: number = 3;
  public constructor(public data: string) { super(); }
  get nodeValue(): string { return this.data; }
  set nodeValue(value: string) { this.data = value; }
}

export class FakeComment extends FakeNode {
  readonly nodeType: number = 8;
  public constructor(public data: string) { super(); }
  get nodeValue(): string { return this.data; }
  set nodeValue(value: string) { this.data = value; }
}

class FakeFragment extends FakeNode {
  appendChild(node: FakeNode): FakeNode { append_child(this, node); return node; }
  removeChild(node: FakeNode): FakeNode { remove_child(this, node); return node; }
  replaceChildren(...nodes: FakeNode[]): void {
    for (const child of [...this.childNodes]) remove_child(this, child);
    for (const node of nodes) this.appendChild(node);
  }
}

export class FakeStyle {
  cssText = "";
  readonly values = new Map<string, string>();
  setProperty(name: string, value: string): void { this.values.set(name, value); }
  removeProperty(name: string): void { this.values.delete(name); }
}

export class FakeElement extends FakeNode {
  get firstChild(): FakeNode | null { return this.childNodes[0] ?? null; }
  readonly nodeType: number = 1;
  readonly attrs = new Map<string, string>();
  readonly style = new FakeStyle();
  readonly namespaceURI: string;
  readonly content: FakeFragment | undefined;
  replaceWrites = 0;
  failReplace = false;
  failInsert = false;
  beforeReplace: (() => void) | undefined;
  readonly listeners = new Map<string, Set<Readonly<{
    listener: EventListenerOrEventListenerObject;
    options: AddEventListenerOptions;
  }>>>();

  public constructor(public readonly tagName: string, namespace = "http://www.w3.org/1999/xhtml") {
    super();
    this.namespaceURI = namespace;
    this.content = tagName.toLowerCase() === "template" ? new FakeFragment() : undefined;
  }

  get localName(): string {
    return this.namespaceURI === "http://www.w3.org/2000/svg" ? this.tagName : this.tagName.toLowerCase();
  }

  appendChild(node: FakeNode): FakeNode {
    if (node instanceof FakeFragment) {
      for (const child of [...node.childNodes]) append_child(this, child);
      return node;
    }
    append_child(this, node);
    return node;
  }

  insertBefore(node: FakeNode, reference: FakeNode | null): FakeNode {
    if (this.failInsert) throw new Error("forced structural DOM failure");
    if (node instanceof FakeFragment) {
      for (const child of [...node.childNodes]) this.insertBefore(child, reference);
      return node;
    }
    node.parentNode?.removeChild(node);
    const index = reference === null ? this.childNodes.length : this.childNodes.indexOf(reference);
    this.childNodes.splice(index < 0 ? this.childNodes.length : index, 0, node);
    node.parentNode = this;
    return node;
  }

  removeChild(node: FakeNode): FakeNode { remove_child(this, node); return node; }

  replaceChild(node: FakeNode, old: FakeNode): FakeNode {
    const index = this.childNodes.indexOf(old);
    if (index < 0 || node.parentNode !== null) throw new Error("Unexpected fake replacement.");
    this.childNodes.splice(index, 1, node);
    node.parentNode = this;
    old.parentNode = undefined;
    return old;
  }

  replaceChildren(...nodes: FakeNode[]): void {
    if (this.failReplace) throw new Error("forced structural DOM failure");
    this.beforeReplace?.();
    this.replaceWrites += 1;
    for (const child of [...this.childNodes]) remove_child(this, child);
    for (const node of nodes) this.appendChild(node);
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === "style") this.style.cssText = value;
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
    if (name === "style") this.style.cssText = "";
  }
  getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }
  getAttributeNames(): string[] { return [...this.attrs.keys()]; }
  hasAttribute(name: string): boolean { return this.attrs.has(name); }
  querySelectorAll(): FakeElement[] { return []; }
  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    if (listener === null) return;
    const records = this.listeners.get(type) ?? new Set();
    records.add(Object.freeze({ listener, options: typeof options === "boolean" ? { capture: options } : { ...options } }));
    this.listeners.set(type, records);
  }
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
    if (listener === null) return;
    const capture = typeof options === "boolean" ? options : !!options?.capture;
    const records = this.listeners.get(type);
    if (records === undefined) return;
    for (const record of records) if (record.listener === listener && !!record.options.capture === capture) records.delete(record);
    if (records.size === 0) this.listeners.delete(type);
  }
  dispatchEvent(event: Event): boolean {
    const records = this.listeners.get(event.type);
    if (records === undefined) return !event.defaultPrevented;
    for (const record of [...records]) {
      if (typeof record.listener === "function") record.listener(event);
      else record.listener.handleEvent(event);
      if (record.options.once) records.delete(record);
    }
    if (records.size === 0) this.listeners.delete(event.type);
    return !event.defaultPrevented;
  }
}

function append_child(parent: FakeElement | FakeFragment, node: FakeNode): void {
  node.parentNode?.removeChild(node);
  parent.childNodes.push(node);
  node.parentNode = parent;
}

function remove_child(parent: FakeElement | FakeFragment, node: FakeNode): void {
  const index = parent.childNodes.indexOf(node);
  if (index >= 0) parent.childNodes.splice(index, 1);
  if (node.parentNode === parent) node.parentNode = null;
}

const fakeDocument = {
  createTextNode: (value: string) => new FakeText(value),
  createComment: (value: string) => new FakeComment(value),
  createDocumentFragment: () => new FakeFragment(),
  createElement: (tag: string) => new FakeElement(tag),
  createElementNS: (namespace: string, tag: string) => new FakeElement(tag, namespace),
};

export function install_fake_document(): void {
  Reflect.set(globalThis, "document", fakeDocument);
  Reflect.set(globalThis, "Node", { TEXT_NODE: 3 });
}
