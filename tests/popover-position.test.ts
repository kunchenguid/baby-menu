import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_POPOVER_SIZE,
  MAX_POPOVER_HEIGHT,
  MIN_POPOVER_HEIGHT,
  MIN_POPOVER_WIDTH,
  RENDERER_RELOAD_LIMIT,
  RENDERER_RELOAD_WINDOW_MS,
  applyPopoverGlass,
  calculatePopoverBounds,
  createPopoverOptions,
  createRendererReloadBudget,
  loadPopoverRenderer,
  resolvePopoverTranslucency,
  responsivePopoverSize,
} from "../src/main/popover";

function createRendererWindow() {
  return {
    loadURL: vi.fn(async () => undefined),
    loadFile: vi.fn(async () => undefined),
  };
}

describe("calculatePopoverBounds", () => {
  it("uses the design-system tray popover width by default", () => {
    expect(DEFAULT_POPOVER_SIZE.width).toBe(504);
    expect(createPopoverOptions("/app/preload.js").width).toBe(504);
  });

  it("clamps content-driven popover width and height to a usable range", () => {
    expect(MIN_POPOVER_HEIGHT).toBe(220);
    expect(MAX_POPOVER_HEIGHT).toBe(720);
    expect(MIN_POPOVER_WIDTH).toBe(320);
    // Height clamps as before; width passes through above the floor so the
    // popover adapts to whatever canvas the layout reports.
    expect(responsivePopoverSize({ width: 504, height: 140 })).toEqual({ width: 504, height: 220 });
    expect(responsivePopoverSize({ width: 840, height: 420.2 })).toEqual({ width: 840, height: 421 });
    expect(responsivePopoverSize({ width: 504, height: 960 })).toEqual({ width: 504, height: 720 });
    // A layout narrower than the floor is pulled back up to the minimum width.
    expect(responsivePopoverSize({ width: 120, height: 300 })).toEqual({ width: 320, height: 300 });
  });

  it("caps the popover size to the display work area when one is given", () => {
    const workArea = { x: 0, y: 0, width: 700, height: 600 };
    // A layout asking for more than the screen can show is capped to the work
    // area minus edge padding (8px each side), in both dimensions.
    expect(responsivePopoverSize({ width: 2000, height: 2000 }, workArea)).toEqual({
      width: 684,
      height: 584,
    });
  });

  it("centers the popover under a menu bar tray icon", () => {
    const bounds = calculatePopoverBounds(
      { x: 500, y: 0, width: 20, height: 22 },
      { x: 0, y: 0, width: 1440, height: 900 },
      { width: 420, height: 620 },
    );

    expect(bounds).toEqual({ x: 300, y: 30, width: 420, height: 620 });
  });

  it("keeps the popover inside the display work area horizontally", () => {
    const left = calculatePopoverBounds(
      { x: 4, y: 0, width: 18, height: 22 },
      { x: 0, y: 0, width: 800, height: 700 },
      { width: 420, height: 620 },
    );
    const right = calculatePopoverBounds(
      { x: 790, y: 0, width: 18, height: 22 },
      { x: 0, y: 0, width: 800, height: 700 },
      { width: 420, height: 620 },
    );

    expect(left.x).toBe(8);
    expect(right.x).toBe(372);
  });

  it("opens above the tray icon when there is not enough room below", () => {
    const bounds = calculatePopoverBounds(
      { x: 500, y: 650, width: 20, height: 22 },
      { x: 0, y: 0, width: 1440, height: 700 },
      { width: 420, height: 620 },
    );

    expect(bounds.y).toBe(22);
  });

  it("loads localhost renderer URLs during development", async () => {
    const window = createRendererWindow();

    await loadPopoverRenderer(window, "http://localhost:5273/", "/app/out/renderer/index.html");

    expect(window.loadURL).toHaveBeenCalledWith("http://localhost:5273/");
    expect(window.loadFile).not.toHaveBeenCalled();
  });

  it("falls back to the renderer file for non-local renderer URLs", async () => {
    const window = createRendererWindow();

    await loadPopoverRenderer(window, "https://example.com/", "/app/out/renderer/index.html");

    expect(window.loadURL).not.toHaveBeenCalled();
    expect(window.loadFile).toHaveBeenCalledWith("/app/out/renderer/index.html");
  });

  it("ignores dev renderer URLs in packaged builds", async () => {
    const window = createRendererWindow();

    await loadPopoverRenderer(window, "http://localhost:5273/", "/app/out/renderer/index.html", {
      isPackaged: true,
    });

    expect(window.loadURL).not.toHaveBeenCalled();
    expect(window.loadFile).toHaveBeenCalledWith("/app/out/renderer/index.html");
  });
});

describe("createPopoverOptions", () => {
  it("creates a hidden, frameless, non-activating panel that can float over full-screen apps", () => {
    const options = createPopoverOptions("/app/preload.cjs");

    // The macOS panel type joins every Space (including full-screen ones) and becomes
    // the key window without activating the app, so opening the popover never makes
    // macOS switch Spaces and cursor tracking still has a key window.
    expect(options).toMatchObject({
      type: "panel",
      fullscreenable: false,
      frame: false,
      show: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
    });
  });

  it("re-joins the current Space every time the panel is shown", () => {
    // macOS prunes a hidden panel's Space membership when a full-screen Space is torn
    // down, and showing a plain join-all-Spaces panel does not restore it, so the tray
    // click later "opens" the popover on no visible Space. A transient window (hidden
    // in Mission Control) is placed on the active Space each time it is ordered in.
    expect(createPopoverOptions("/app/preload.cjs").hiddenInMissionControl).toBe(true);
  });

  it("has no vibrancy by default", () => {
    expect(createPopoverOptions("/app/preload.cjs", false, "darwin").vibrancy).toBeUndefined();
  });

  it("starts transparent with an active effect state on macOS, so glass can be switched on live", () => {
    // setVibrancy alone cannot make a window created opaque see-through, and the
    // effect state can only be chosen at creation.
    expect(createPopoverOptions("/app/preload.cjs", false, "darwin")).toMatchObject({
      transparent: true,
      backgroundColor: "#00000000",
      visualEffectState: "active",
    });
  });

  it("keeps the window opaque off macOS, where there is no vibrancy", () => {
    const options = createPopoverOptions("/app/preload.cjs", false, "linux");

    expect(options.transparent).toBeUndefined();
    expect(options.backgroundColor).toBe("#0B0B0C");
  });

  it("adds popover vibrancy at creation when glass was already on", () => {
    expect(createPopoverOptions("/app/preload.cjs", true, "darwin").vibrancy).toBe("popover");
  });

  it("keeps the renderer isolated behind the preload bridge", () => {
    expect(createPopoverOptions("/app/preload.cjs").webPreferences).toEqual({
      preload: "/app/preload.cjs",
      contextIsolation: true,
      nodeIntegration: false,
    });
  });
});

describe("createRendererReloadBudget", () => {
  it("allows a bounded number of reloads per window, then refills as old reloads age out", () => {
    let now = 1_000;
    const budget = createRendererReloadBudget(() => now);

    for (let index = 0; index < RENDERER_RELOAD_LIMIT; index += 1) {
      expect(budget.tryConsume()).toBe(true);
    }
    expect(budget.tryConsume()).toBe(false);

    now += RENDERER_RELOAD_WINDOW_MS - 1;
    expect(budget.tryConsume()).toBe(false);

    now += 1;
    expect(budget.tryConsume()).toBe(true);
  });
});

describe("resolvePopoverTranslucency", () => {
  it("is off unless the user asked for glass", () => {
    expect(resolvePopoverTranslucency(false, "darwin", false)).toEqual({ active: false });
  });

  it("is on for a request on macOS with Reduce Transparency off", () => {
    expect(resolvePopoverTranslucency(true, "darwin", false)).toEqual({ active: true });
  });

  it("falls back to opaque, with a reason, under macOS Reduce Transparency", () => {
    expect(resolvePopoverTranslucency(true, "darwin", true)).toEqual({
      active: false,
      blockedReason: "Reduce Transparency is on in macOS Accessibility settings.",
    });
  });

  it("is unavailable off macOS, where vibrancy does not exist", () => {
    expect(resolvePopoverTranslucency(true, "linux", false).active).toBe(false);
  });
});

describe("applyPopoverGlass", () => {
  it("turns popover vibrancy on for a live window", () => {
    const window = { setVibrancy: vi.fn() };

    applyPopoverGlass(window, true);

    expect(window.setVibrancy).toHaveBeenCalledWith("popover");
  });

  it("turns vibrancy off again", () => {
    const window = { setVibrancy: vi.fn() };

    applyPopoverGlass(window, false);

    expect(window.setVibrancy).toHaveBeenCalledWith(null);
  });
});
