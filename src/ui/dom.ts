/** A small DOM helper for the built-in interface. Only called when a viewer is mounted, never at import time. */

/** Makes an element with a class name and, if given, plain text (never HTML). */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
