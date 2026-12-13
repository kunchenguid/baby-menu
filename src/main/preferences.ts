import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const DEFAULT_TRANSLUCENT_POPOVER_TRANSPARENCY = 68;
export const MIN_TRANSLUCENT_POPOVER_TRANSPARENCY = 10;
export const MAX_TRANSLUCENT_POPOVER_TRANSPARENCY = 90;

export type BabyMenuPreferences = {
  openAtLogin: boolean;
  /** Persisted embedded-agent choice; absent until the user picks one. */
  agentName?: string;
  /** Opt-in frosted-glass popover (macOS). Stored only while on, so the default stays off. */
  translucentPopover?: boolean;
  /** How much of the glass window shows through, in percent; absent means the default. */
  translucentPopoverTransparency?: number;
};

type LoginItemApp = {
  setLoginItemSettings: (settings: { openAtLogin: boolean }) => void;
};

export type PreferencesService = {
  get: () => Promise<BabyMenuPreferences>;
  setOpenAtLogin: (openAtLogin: boolean) => Promise<BabyMenuPreferences>;
  setAgent: (agentName: string) => Promise<BabyMenuPreferences>;
  setTranslucentPopover: (translucentPopover: boolean) => Promise<BabyMenuPreferences>;
  setTranslucentPopoverTransparency: (percent: number) => Promise<BabyMenuPreferences>;
  apply: () => Promise<BabyMenuPreferences>;
};

type CreatePreferencesServiceOptions = {
  userDataDir: string;
  app: LoginItemApp;
  defaultOpenAtLogin?: boolean;
  allowOpenAtLogin?: boolean;
};

export function createPreferencesService({
  userDataDir,
  app,
  defaultOpenAtLogin = true,
  allowOpenAtLogin = true,
}: CreatePreferencesServiceOptions): PreferencesService {
  const filePath = join(userDataDir, "preferences.json");

  function normalizePreferences(preferences: BabyMenuPreferences): BabyMenuPreferences {
    const agentName = preferences.agentName?.trim();
    return {
      openAtLogin: allowOpenAtLogin && preferences.openAtLogin,
      ...(agentName ? { agentName } : {}),
      ...(preferences.translucentPopover === true ? { translucentPopover: true } : {}),
      ...(typeof preferences.translucentPopoverTransparency === "number" &&
      Number.isFinite(preferences.translucentPopoverTransparency)
        ? {
            translucentPopoverTransparency: Math.round(
              Math.min(
                MAX_TRANSLUCENT_POPOVER_TRANSPARENCY,
                Math.max(MIN_TRANSLUCENT_POPOVER_TRANSPARENCY, preferences.translucentPopoverTransparency),
              ),
            ),
          }
        : {}),
    };
  }

  function applyLoginItemSettings(preferences: BabyMenuPreferences): void {
    if (!allowOpenAtLogin) return;
    app.setLoginItemSettings({ openAtLogin: preferences.openAtLogin });
  }

  async function readPreferences(): Promise<BabyMenuPreferences> {
    try {
      const parsed = JSON.parse(await readFile(filePath, "utf8")) as Partial<BabyMenuPreferences>;
      return normalizePreferences({
        openAtLogin: parsed.openAtLogin ?? defaultOpenAtLogin,
        agentName: parsed.agentName,
        translucentPopover: parsed.translucentPopover,
        translucentPopoverTransparency: parsed.translucentPopoverTransparency,
      });
    } catch {
      return normalizePreferences({ openAtLogin: defaultOpenAtLogin });
    }
  }

  async function writePreferences(preferences: BabyMenuPreferences): Promise<BabyMenuPreferences> {
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(preferences, null, 2)}\n`);
    return preferences;
  }

  return {
    get: readPreferences,
    async setOpenAtLogin(openAtLogin) {
      const current = await readPreferences();
      const preferences = await writePreferences(normalizePreferences({ ...current, openAtLogin }));
      applyLoginItemSettings(preferences);
      return preferences;
    },
    async setAgent(agentName) {
      const current = await readPreferences();
      return writePreferences(normalizePreferences({ ...current, agentName }));
    },
    async setTranslucentPopover(translucentPopover) {
      const current = await readPreferences();
      return writePreferences(normalizePreferences({ ...current, translucentPopover }));
    },
    async setTranslucentPopoverTransparency(percent) {
      const current = await readPreferences();
      return writePreferences(normalizePreferences({ ...current, translucentPopoverTransparency: percent }));
    },
    async apply() {
      const preferences = await readPreferences();
      applyLoginItemSettings(preferences);
      return preferences;
    },
  };
}
