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

// The host is authoritative for the blocked reason. Its own Reduce Transparency
// reading can trail the renderer's media query, so re-read once more shortly after.
export function watchReducedTransparency(onSettings: (settings: BabyMenuSettings) => void): () => void {
  const query = window.matchMedia?.("(prefers-reduced-transparency: reduce)");
  if (!query?.addEventListener) return () => undefined;
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = () => {
    void window.babyMenu?.settings?.get().then((settings) => {
      if (!cancelled) onSettings(settings);
    });
  };
  const onChange = () => {
    read();
    clearTimeout(timer);
    timer = setTimeout(read, 300);
  };
  query.addEventListener("change", onChange);
  return () => {
    cancelled = true;
    clearTimeout(timer);
    query.removeEventListener("change", onChange);
  };
}
