import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPreferencesService } from "../src/main/preferences";

describe("preferences service", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it("defaults to opening at login until the user opts out", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const appFacade = {
      setLoginItemSettings: vi.fn(),
    };
    const service = createPreferencesService({ userDataDir, app: appFacade });

    await expect(service.get()).resolves.toEqual({ openAtLogin: true });
    await expect(service.apply()).resolves.toEqual({ openAtLogin: true });

    expect(appFacade.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: true });
  });

  it("can default to not opening at login for source dev mode", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const appFacade = {
      setLoginItemSettings: vi.fn(),
    };
    const service = createPreferencesService({ userDataDir, app: appFacade, defaultOpenAtLogin: false });

    await expect(service.get()).resolves.toEqual({ openAtLogin: false });
    await expect(service.apply()).resolves.toEqual({ openAtLogin: false });

    expect(appFacade.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: false });
  });

  it("prevents source dev mode from enabling open at login", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const appFacade = {
      setLoginItemSettings: vi.fn(),
    };
    const service = createPreferencesService({
      userDataDir,
      app: appFacade,
      defaultOpenAtLogin: false,
      allowOpenAtLogin: false,
    });

    await expect(service.setOpenAtLogin(true)).resolves.toEqual({ openAtLogin: false });
    await expect(service.get()).resolves.toEqual({ openAtLogin: false });

    expect(appFacade.setLoginItemSettings).not.toHaveBeenCalled();
    await expect(readFile(join(userDataDir, "preferences.json"), "utf8")).resolves.toContain('"openAtLogin": false');
  });

  it("persists and applies an explicit open-at-login opt-out", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const appFacade = {
      setLoginItemSettings: vi.fn(),
    };
    const service = createPreferencesService({ userDataDir, app: appFacade });

    await expect(service.setOpenAtLogin(false)).resolves.toEqual({ openAtLogin: false });
    await expect(service.get()).resolves.toEqual({ openAtLogin: false });

    expect(appFacade.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: false });
    await expect(readFile(join(userDataDir, "preferences.json"), "utf8")).resolves.toContain('"openAtLogin": false');
  });

  it("keeps the translucent popover off until the user opts in, and stores it only while on", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const service = createPreferencesService({ userDataDir, app: { setLoginItemSettings: vi.fn() }, defaultOpenAtLogin: false });

    await expect(service.get()).resolves.toEqual({ openAtLogin: false });
    await expect(service.setTranslucentPopover(true)).resolves.toEqual({ openAtLogin: false, translucentPopover: true });
    await expect(service.get()).resolves.toEqual({ openAtLogin: false, translucentPopover: true });
    await expect(service.setTranslucentPopover(false)).resolves.toEqual({ openAtLogin: false });
  });

  it("stores the glass transparency within its 10 to 90 range", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const service = createPreferencesService({ userDataDir, app: { setLoginItemSettings: vi.fn() }, defaultOpenAtLogin: false });

    await expect(service.setTranslucentPopoverTransparency(45)).resolves.toEqual({ openAtLogin: false, translucentPopoverTransparency: 45 });
    await expect(service.setTranslucentPopoverTransparency(100)).resolves.toEqual({ openAtLogin: false, translucentPopoverTransparency: 90 });
    await expect(service.setTranslucentPopoverTransparency(0)).resolves.toEqual({ openAtLogin: false, translucentPopoverTransparency: 10 });
  });

  it("keeps the last slider value and the agent choice when saves overlap", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const service = createPreferencesService({ userDataDir, app: { setLoginItemSettings: vi.fn() }, defaultOpenAtLogin: false });

    // A slider drag saves on every step without waiting for the previous save.
    await Promise.all([
      service.setTranslucentPopover(true),
      service.setAgent("codex"),
      service.setTranslucentPopoverTransparency(20),
      service.setTranslucentPopoverTransparency(30),
      service.setTranslucentPopoverTransparency(40),
    ]);

    await expect(service.get()).resolves.toEqual({
      openAtLogin: false,
      agentName: "codex",
      translucentPopover: true,
      translucentPopoverTransparency: 40,
    });
  });

  it("has no agent preference until the user picks one", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const service = createPreferencesService({ userDataDir, app: { setLoginItemSettings: vi.fn() } });

    await expect(service.get()).resolves.not.toHaveProperty("agentName");
  });

  it("persists the chosen agent without disturbing the login preference", async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), "baby-menu-prefs-"));
    tempDirs.push(userDataDir);
    const service = createPreferencesService({ userDataDir, app: { setLoginItemSettings: vi.fn() }, defaultOpenAtLogin: false });

    await expect(service.setAgent("codex")).resolves.toEqual({ openAtLogin: false, agentName: "codex" });
    await expect(service.get()).resolves.toEqual({ openAtLogin: false, agentName: "codex" });
    await expect(readFile(join(userDataDir, "preferences.json"), "utf8")).resolves.toContain('"agentName": "codex"');
  });
});
