export function keyboardScroll(element: HTMLElement | null) {
  if (!element) return;
  const measure = () => {
    element.tabIndex = element.scrollHeight > element.clientHeight ? 0 : -1;
  };
  const resize = new ResizeObserver(measure);
  measure();
  resize.observe(element);
  return () => resize.disconnect();
}
