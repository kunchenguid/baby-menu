// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const css = readFileSync(resolve(import.meta.dirname, "../src/renderer/styles.css"), "utf8").replace(
  /@import[^;]*;/,
  "",
);

// A dialog can make the macOS window taller than .app-shell. Whatever lies
// below the shell is the html/body/#root page, which must stay opaque unless
// glass is on, or the desktop shows through.
describe("page background outside .app-shell", () => {
  beforeEach(() => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    document.body.innerHTML = '<div id="root"><div class="app-shell"></div></div>';
  });

  afterEach(() => {
    document.head.innerHTML = "";
    document.documentElement.removeAttribute("data-translucent");
  });

  const pageBackgrounds = () =>
    [document.documentElement, document.body, document.getElementById("root")!].map((el) =>
      getComputedStyle(el).background.trim(),
    );

  it("is opaque with glass off, so a dialog taller than the shell never shows the desktop", () => {
    for (const background of pageBackgrounds()) {
      expect(background).toContain("--bg-stage");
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
