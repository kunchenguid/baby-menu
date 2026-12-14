// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const theme = readFileSync(resolve(import.meta.dirname, "../src/renderer/colors_and_type.css"), "utf8");
const css = readFileSync(resolve(import.meta.dirname, "../src/renderer/styles.css"), "utf8").replace(
  /@import[^;]*;/,
  theme,
);

// A dialog can make the macOS window taller than .app-shell. Whatever lies
// below the shell is the html/body/#root page, which must stay opaque unless
// glass is on, or the desktop shows through.
describe("page background outside .app-shell", () => {
  beforeEach(() => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    document.body.innerHTML = `
      <div id="root"><div class="app-shell" style="height: 200px"></div></div>
      <div role="dialog" data-bm-overlay style="height: 900px"></div>
    `;
  });

  afterEach(() => {
    document.head.innerHTML = "";
    document.documentElement.removeAttribute("data-translucent");
  });

  const pageBackgrounds = () =>
    [document.documentElement, document.body, document.getElementById("root")!].map((el) => {
      const swatch = document.createElement("div");
      swatch.style.background = getComputedStyle(el).background.replace(
        /var\((--[\w-]+)\)/g,
        (_, token: string) => getComputedStyle(document.documentElement).getPropertyValue(token).trim(),
      );
      return swatch.style.backgroundColor;
    });

  it.each([false, true])("is opaque with glass off (previously enabled: %s)", (previouslyEnabled) => {
    if (previouslyEnabled) {
      document.documentElement.setAttribute("data-translucent", "");
      for (const background of pageBackgrounds()) {
        expect(["transparent", "rgba(0, 0, 0, 0)"]).toContain(background);
      }
      document.documentElement.removeAttribute("data-translucent");
    }
    for (const background of pageBackgrounds()) {
      expect(background).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    }
  });

  it("is transparent with glass on, so the blurred window shows through", () => {
    document.documentElement.setAttribute("data-translucent", "");
    for (const background of pageBackgrounds()) {
      // jsdom reports transparent as rgba(0, 0, 0, 0).
      expect(["transparent", "rgba(0, 0, 0, 0)"]).toContain(background);
    }
  });
});
