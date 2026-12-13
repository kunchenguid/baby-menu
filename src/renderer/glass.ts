import type { BabyMenuSettings } from "../shared/contracts";

// The shell tint is the share of the window that stays opaque: 100 minus the
// transparency the user picked.
export function applyGlassTransparency(transparency: number | undefined): void {
  if (transparency === undefined) return;
  document.documentElement.style.setProperty("--glass-tint", `${100 - transparency}%`);
}

type GlassSettings = Pick<
  BabyMenuSettings,
  "translucentPopover" | "translucentPopoverBlockedReason" | "translucentPopoverTransparency"
>;

// Mirrors the window glass the host paints. The renderer also reads the system's
// Reduce Transparency itself so it can follow a change while the popover is open.
export function applyGlass(settings: GlassSettings): void {
  const reduced = window.matchMedia?.("(prefers-reduced-transparency: reduce)").matches === true;
  const active = settings.translucentPopover === true && !settings.translucentPopoverBlockedReason && !reduced;
  document.documentElement.toggleAttribute("data-translucent", active);
  applyGlassTransparency(settings.translucentPopoverTransparency);
}
