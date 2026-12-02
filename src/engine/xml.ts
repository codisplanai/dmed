/** Parse an XML string into a Document, stripping any UTF-8 BOM and returning null on error. */
export function parseXmlDocument(xml: string): Document | null {
  const clean = xml.replace(/^\uFEFF/, '').trim();
  if (!clean) {
    return null;
  }

  const doc = new DOMParser().parseFromString(clean, 'application/xml');
  if (!doc.documentElement || getElementsByLocalName(doc, 'parsererror').length > 0) {
    return null;
  }
  return doc;
}

/** Return all elements under root whose localName matches (ignoring XML namespaces/prefixes). */
export function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const all = root.getElementsByTagName('*');
  const matches: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName) {
      matches.push(el);
    }
  }
  return matches;
}

/** Return the first descendant matching localNames in priority order, or null. */
export function getFirstDescendant(
  root: Document | Element,
  localNames: string[],
): Element | null {
  for (const name of localNames) {
    const found = getElementsByLocalName(root, name)[0];
    if (found) {
      return found;
    }
  }
  return null;
}

/** Return the first direct child element of parent matching localNames in priority order, or null. */
export function getDirectChild(parent: Element, localNames: string[]): Element | null {
  const children = parent.children;
  for (const name of localNames) {
    for (let i = 0; i < children.length; i++) {
      if (children[i].localName === name) {
        return children[i];
      }
    }
  }
  return null;
}

/** Return the first non-empty trimmed text content matching localNames in priority order. */
export function getFirstText(
  root: Document | Element,
  localNames: string[],
): string | undefined {
  for (const name of localNames) {
    const elements = getElementsByLocalName(root, name);
    for (const el of elements) {
      const text = el.textContent?.trim();
      if (text) {
        return text;
      }
    }
  }
  return undefined;
}
