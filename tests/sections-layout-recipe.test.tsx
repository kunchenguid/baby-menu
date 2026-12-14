// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, act } from "@testing-library/react";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { BabyMenuLayout } from "../src/shared/contracts";

// Intent: the sections-layout recipe (tiles on top, each press toggles its panel
// below, several open at once, last open set restored) hands the embedded agent a
// reference layout.tsx. The recipe is the product, so this runs that reference code.

const recipePath = resolve(import.meta.dirname, "../extensions/recipes/sections-layout.html");
const scratchRoot = resolve(import.meta.dirname, "../node_modules/.cache");

function unescapeHtml(s: string): string {
  return s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

function codeBlock(html: string, startsWith: string): string {
  const blocks = [...html.matchAll(/<pre[^>]*><code>([\s\S]*?)<\/code><\/pre>/g)].map((m) => unescapeHtml(m[1]));
  const found = blocks.find((b) => b.startsWith(startsWith));
  if (!found) throw new Error(`recipe has no code block starting with ${startsWith}`);
  return found;
}

let scratch = "";
let Layout: BabyMenuLayout;
let publishSummary: (id: string, summary: null | { text: string; tone: "live" | "warn" | "danger" | "muted" }) => void;

beforeAll(async () => {
  const html = await readFile(recipePath, "utf8");
  await mkdir(scratchRoot, { recursive: true });
  scratch = await mkdtemp(join(scratchRoot, "sections-layout-"));
  await writeFile(join(scratch, "layout.tsx"), codeBlock(html, "// layout.tsx"));
  await writeFile(join(scratch, "summary.ts"), codeBlock(html, "// <extension-id>/summary.ts"));
  Layout = (await import(/* @vite-ignore */ join(scratch, "layout.tsx"))).default;
  publishSummary = (await import(/* @vite-ignore */ join(scratch, "summary.ts"))).publishSummary;
});

afterAll(() => rm(scratch, { recursive: true, force: true }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.babyMenu;
  delete (globalThis as { __babyMenuSummaries?: unknown }).__babyMenuSummaries;
});

// A real sqlite-shaped store: the layout writes with INSERT ... ON CONFLICT and reads with SELECT.
function stubDb(initial?: string) {
  const rows = new Map<string, string>();
  if (initial !== undefined) rows.set("open_sections", initial);
  window.babyMenu = {
    db: {
      exec: async () => undefined,
      get: async (_sql: string, params?: unknown[]) => {
        const v = rows.get(String(params?.[0]));
        return v === undefined ? undefined : { value: v };
      },
      run: async (_sql: string, params?: unknown[]) => {
        rows.set(String(params?.[0]), String(params?.[1]));
        return { changes: 1 };
      },
    },
  } as unknown as typeof window.babyMenu;
  return rows;
}

const widgets = [
  { id: "alpha", title: "ALPHA" },
  { id: "bravo", title: "BRAVO" },
  { id: "charlie", title: "CHARLIE" },
];
const renderWidget = (id: string) => <span>{`${id}-body`}</span>;

function panel(id: string): HTMLElement {
  return document.getElementById(`panel-${id}`) as HTMLElement;
}

describe("sections-layout recipe reference layout", () => {
  it("starts with every panel hidden but mounted, so widget refresh keeps running", () => {
    stubDb();
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);

    for (const w of widgets) {
      expect(panel(w.id).hidden).toBe(true);
      expect(panel(w.id).textContent).toBe(`${w.id}-body`);
      expect(screen.getByRole("button", { name: new RegExp(w.title) }).getAttribute("aria-expanded")).toBe("false");
    }
  });

  it("opens and closes panels per tile, with several open at once", async () => {
    stubDb();
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);

    fireEvent.click(screen.getByRole("button", { name: /ALPHA/ }));
    fireEvent.click(screen.getByRole("button", { name: /CHARLIE/ }));
    expect(panel("alpha").hidden).toBe(false);
    expect(panel("bravo").hidden).toBe(true);
    expect(panel("charlie").hidden).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /ALPHA/ }));
    expect(panel("alpha").hidden).toBe(true);
    expect(panel("charlie").hidden).toBe(false);
  });

  it("saves the open set and restores it on the next mount, ignoring ids that no longer exist", async () => {
    const rows = stubDb();
    const first = render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    fireEvent.click(screen.getByRole("button", { name: /BRAVO/ }));
    await waitFor(() => expect(rows.get("open_sections")).toBe(JSON.stringify(["bravo"])));
    first.unmount();

    stubDb(JSON.stringify(["bravo", "removed-widget"]));
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    await waitFor(() => expect(panel("bravo").hidden).toBe(false));
    expect(panel("alpha").hidden).toBe(true);
    expect(document.getElementById("panel-removed-widget")).toBeNull();
  });

  it("starts closed when the saved value is unreadable", async () => {
    stubDb("{not json");
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    await act(async () => undefined);

    expect(panel("alpha").hidden).toBe(true);
  });

  it.each(["exec", "get"] as const)("keeps panels usable when database %s rejects during loading", async (operation) => {
    stubDb(JSON.stringify(["alpha"]));
    vi.spyOn(window.babyMenu!.db, operation).mockRejectedValue(new Error("Database unavailable"));
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    await act(async () => undefined);

    for (const widget of widgets) expect(panel(widget.id).hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /BRAVO/ }));
    expect(panel("bravo").hidden).toBe(false);
  });

  it("reports a failed save while keeping panels usable for later changes", async () => {
    const rows = stubDb("[]");
    const error = new Error("SQLITE_FULL");
    vi.spyOn(window.babyMenu!.db, "run").mockRejectedValueOnce(error);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    await act(async () => undefined);

    fireEvent.click(screen.getByRole("button", { name: /BRAVO/ }));
    await waitFor(() => expect(warn).toHaveBeenCalledWith(
      "Could not save open sections; changes may be lost after restart.",
      error,
    ));
    expect(panel("bravo").hidden).toBe(false);
    expect(rows.get("open_sections")).toBe("[]");

    fireEvent.click(screen.getByRole("button", { name: /ALPHA/ }));
    await waitFor(() => expect(JSON.parse(rows.get("open_sections")!)).toEqual(["bravo", "alpha"]));
    expect(panel("bravo").hidden).toBe(false);
    expect(panel("alpha").hidden).toBe(false);
  });

  it("keeps a click made before the saved value arrives", async () => {
    const rows = stubDb(JSON.stringify(["alpha"]));
    const db = window.babyMenu!.db;
    const realGet = db.get;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    db.get = (async (...args: Parameters<typeof realGet>) => {
      const snapshot = await realGet(...args);
      await gate;
      return snapshot;
    }) as typeof realGet;
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    await act(async () => undefined);

    fireEvent.click(screen.getByRole("button", { name: /BRAVO/ }));
    fireEvent.click(screen.getByRole("button", { name: /BRAVO/ }));
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(panel("alpha").hidden).toBe(true);
    expect(panel("bravo").hidden).toBe(true);
    expect(rows.get("open_sections")).toBe("[]");
  });

  it("persists widget removal so it returns closed after a layout reload", async () => {
    const rows = stubDb(JSON.stringify(["bravo"]));
    const view = render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    await waitFor(() => expect(panel("bravo").hidden).toBe(false));

    view.rerender(<Layout widgets={[widgets[0], widgets[2]]} renderWidget={renderWidget} />);
    await waitFor(() => expect(rows.get("open_sections")).toBe("[]"));
    view.rerender(<Layout widgets={widgets} renderWidget={renderWidget} />);
    expect(panel("bravo").hidden).toBe(true);
    view.unmount();

    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    await act(async () => undefined);
    expect(panel("bravo").hidden).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /BRAVO/ }));
    await waitFor(() => expect(rows.get("open_sections")).toBe(JSON.stringify(["bravo"])));
    expect(panel("bravo").hidden).toBe(false);
  });

  it.each(["before", "after"])("keeps a removed widget closed when it returns %s a delayed read completes", async (returnTime) => {
    const rows = stubDb(JSON.stringify(["bravo", "charlie"]));
    const db = window.babyMenu!.db;
    const realGet = db.get;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    db.get = (async (...args: Parameters<typeof realGet>) => {
      const snapshot = await realGet(...args);
      await gate;
      return snapshot;
    }) as typeof realGet;
    const view = render(<Layout widgets={widgets.slice(0, 2)} renderWidget={renderWidget} />);
    await act(async () => undefined);

    view.rerender(<Layout widgets={[widgets[0]]} renderWidget={renderWidget} />);
    if (returnTime === "before") {
      view.rerender(<Layout widgets={widgets.slice(0, 2)} renderWidget={renderWidget} />);
    }
    await act(async () => release());
    view.rerender(<Layout widgets={widgets} renderWidget={renderWidget} />);

    expect(panel("bravo").hidden).toBe(true);
    expect(panel("charlie").hidden).toBe(false);
    await waitFor(() => expect(rows.get("open_sections")).toBe(JSON.stringify(["charlie"])));
    view.unmount();

    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    await act(async () => undefined);
    expect(panel("bravo").hidden).toBe(true);
    expect(panel("charlie").hidden).toBe(false);
  });

  it("keeps saved panels pending while the host first passes only a starter widget", async () => {
    stubDb(JSON.stringify(["bravo"]));
    const view = render(<Layout widgets={[{ id: "starter", title: "STARTER" }]} renderWidget={renderWidget} />);
    await act(async () => undefined);

    view.rerender(<Layout widgets={widgets} renderWidget={renderWidget} />);

    expect(panel("bravo").hidden).toBe(false);
  });

  it("clears a tile's summary when the widget publishes null", () => {
    stubDb();
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    act(() => publishSummary("alpha", { text: "swap 4.2 GB", tone: "danger" }));
    act(() => publishSummary("alpha", null));

    expect(screen.getByRole("button", { name: /ALPHA/ }).textContent).toBe("ALPHA");
  });

  it("shows a published summary on its tile and nothing for a widget that published none", async () => {
    stubDb();
    render(<Layout widgets={widgets} renderWidget={renderWidget} />);
    const alpha = screen.getByRole("button", { name: /ALPHA/ });
    expect(alpha.textContent).toBe("ALPHA");

    act(() => publishSummary("alpha", { text: "swap 4.2 GB", tone: "danger" }));

    expect(alpha.textContent).toContain("swap 4.2 GB");
    expect(screen.getByRole("button", { name: /BRAVO/ }).textContent).toBe("BRAVO");
  });
});
