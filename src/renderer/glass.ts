import type { BabyMenuSettings } from "../shared/contracts";
import { REDUCE_TRANSPARENCY_BLOCKED_REASON } from "../shared/popover-glass";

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

// The host's Reduce Transparency reading can lag the renderer's own media query
// when the system setting flips, so that one reason defers to the media query.
export function effectiveBlockedReason(reason: string | undefined): string | undefined {
  const reduced = window.matchMedia?.("(prefers-reduced-transparency: reduce)").matches === true;
  return reason === REDUCE_TRANSPARENCY_BLOCKED_REASON && !reduced ? undefined : reason;
}

// Mirrors the window glass the host paints. The renderer also reads the system's
// Reduce Transparency itself so it can follow a change while the popover is open.
export function applyGlass(settings: GlassSettings): void {
  const reduced = window.matchMedia?.("(prefers-reduced-transparency: reduce)").matches === true;
  const active =
    settings.translucentPopover === true && !effectiveBlockedReason(settings.translucentPopoverBlockedReason) && !reduced;
  document.documentElement.toggleAttribute("data-translucent", active);
  applyGlassTransparency(settings.translucentPopoverTransparency);
}
