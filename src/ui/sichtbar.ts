/** Ruft `los` einmal auf, sobald das Element in die Nähe des Bildschirms kommt. */
export const sichtbar = (los: () => void) => (el: Element) => {
  const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); los(); } }, { rootMargin: '600px' });
  o.observe(el);
  return () => o.disconnect();
};
