// Small DOM lookup helpers that fail loudly when the page markup and the code drift apart.

/** The element with this id; throws when it is missing. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}.`);
  return node as T;
}
