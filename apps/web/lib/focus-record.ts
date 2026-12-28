// Keep the selected record below the sticky navigation, even for tall inspectors.
export function focusRecord(id: string) {
  requestAnimationFrame(() => {
    const panel = document.getElementById(id);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
}
