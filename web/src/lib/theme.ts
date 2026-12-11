// Browser UI colour (mobile address bar) follows the page background.
export function syncThemeColor() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
}
