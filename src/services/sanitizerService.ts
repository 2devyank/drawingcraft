const DISALLOWED_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'embed',
  'object',
  'applet',
  'form',
  'input',
  'button'
]);

export function sanitizeSvg(svgContent: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return svgContent;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgContent, 'image/svg+xml');

    // Check parser errors
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
      console.warn('SVG parse warning:', parserError.textContent);
      return svgContent;
    }

    const removeNodes: Element[] = [];

    // Traverse and clean elements
    const elements = doc.querySelectorAll('*');
    elements.forEach((el) => {
      const tagName = el.tagName.toLowerCase();

      if (DISALLOWED_TAGS.has(tagName)) {
        removeNodes.push(el);
        return;
      }

      // Remove inline event handlers (onload, onclick, etc.) and dangerous attributes
      const attributes = Array.from(el.attributes);
      for (const attr of attributes) {
        const attrName = attr.name.toLowerCase();
        const attrValue = attr.value.trim().toLowerCase();

        if (attrName.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if (
          (attrName === 'href' || attrName === 'xlink:href') &&
          (attrValue.startsWith('javascript:') || attrValue.startsWith('data:text/html'))
        ) {
          el.removeAttribute(attr.name);
        }
      }
    });

    removeNodes.forEach((node) => node.parentNode?.removeChild(node));

    const serializer = new XMLSerializer();
    return serializer.serializeToString(doc);
  } catch (err) {
    console.error('Failed to sanitize SVG:', err);
    return svgContent;
  }
}

