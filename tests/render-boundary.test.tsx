// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppFailure, RenderBoundary } from "../src/renderer/RenderBoundary";
import { SettingsView } from "../src/renderer/settings/SettingsView";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.babyMenu;
});

function Broken(): never {
  throw new Error("host blew up");
}

describe("RenderBoundary", () => {
  it("shows a readable popover with a working quit when the host UI itself fails", () => {
    const quit = vi.fn(async () => ({ ok: true }));
    window.babyMenu = { app: { quit } } as unknown as typeof window.babyMenu;

    render(
      <RenderBoundary name="popover" fallback={(error) => <AppFailure error={error} />}>
        <Broken />
      </RenderBoundary>,
    );

    expect(screen.getByRole("alert").textContent).toContain("host blew up");
    expect(screen.getByRole("button", { name: "reload" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "quit" }));
    expect(quit).toHaveBeenCalledTimes(1);
  });

  it("logs which surface failed", () => {
    render(
      <RenderBoundary name="layout.tsx" fallback={() => null}>
        <Broken />
      </RenderBoundary>,
    );

    expect(console.error).toHaveBeenCalledWith("[baby-menu] layout.tsx failed to render", expect.any(Error));
  });

  it("keeps settings usable when one extension section throws", () => {
    render(
      <SettingsView
        sections={[
          { extensionId: "bad", title: "bad section", render: () => <Broken /> },
          { extensionId: "good", title: "good section", render: () => <span>good-body</span> },
        ]}
      />,
    );

    expect(screen.getByText("good-body")).toBeTruthy();
    expect(screen.getByText("launch at system start")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("host blew up");
  });

  it("names a failed settings section once, under the title the settings page already draws", () => {
    render(<SettingsView sections={[{ extensionId: "bad", title: "bad section", render: () => <Broken /> }]} />);

    expect(screen.getAllByText("bad section")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "retry bad section" })).toBeTruthy();
  });

  it("clears a failed settings section when the popover reopens with a fixed module", async () => {
    let notifyVisibility: (state: { visible: boolean }) => void = () => undefined;
    let moduleUrl = "/stocks/widget.tsx?v=1";
    window.babyMenu = {
      widgets: { list: async () => [{ id: "stocks.widget", extensionId: "stocks", moduleUrl }] },
      popover: {
        onVisibility: (listener: typeof notifyVisibility) => {
          notifyVisibility = listener;
          return () => undefined;
        },
      },
    } as unknown as typeof window.babyMenu;
    const modules: Record<string, unknown> = {
      "/stocks/widget.tsx?v=1": { settings: { extensionId: "stocks", title: "stocks", render: () => <Broken /> } },
      "/stocks/widget.tsx?v=2": { settings: { extensionId: "stocks", title: "stocks", render: () => <span>fixed-body</span> } },
    };
    const importer = async (url: string) => modules[url];

    render(<SettingsView runtimeImporter={importer} />);
    expect((await screen.findByRole("alert")).textContent).toContain("host blew up");

    moduleUrl = "/stocks/widget.tsx?v=2";
    act(() => notifyVisibility({ visible: true }));

    expect(await screen.findByText("fixed-body")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
