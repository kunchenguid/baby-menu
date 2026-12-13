// The shell tint is the share of the window that stays opaque: 100 minus the
// transparency the user picked.
export function applyGlassTransparency(transparency: number | undefined): void {
  if (transparency === undefined) return;
  document.documentElement.style.setProperty("--glass-tint", `${100 - transparency}%`);
}
