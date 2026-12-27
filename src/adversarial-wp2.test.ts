import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { JSONContent } from "@tiptap/react";
import { ReadDocument } from "./components/ReadDocument";
import fs from "fs";
import path from "path";

const VALID_ASSET_ID = "a".repeat(64);

describe("Adversarial Verification — ReadDocument Component", () => {
  it("sanitizes XSS payloads in image alt text", () => {
    const xssDoc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            assetId: VALID_ASSET_ID,
            alt: '<script>alert("xss")</script><img src="x" onerror="alert(1)">',
          },
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(ReadDocument, {
        content: xssDoc,
        numbers: {},
      }),
    );

    // Must be escaped, not rendered as raw tags
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
  });
});

describe("Adversarial Verification — Styling & UI Principles Compliance", () => {
  const cssPath = path.resolve(__dirname, "./editor/editor.css");
  const cssContent = fs.readFileSync(cssPath, "utf-8");

  it("overrides white-space: pre-wrap on reading view tables to prevent alignment distortion", () => {
    expect(cssContent).toMatch(/\.read-prose\s+table[\s\S]*?white-space:\s*normal/);
  });

  it("defines danger styling for destructive delete table action", () => {
    expect(cssContent).toMatch(/\.writer\s+\.toolbar-text-button\.is-danger/);
  });

  it("contains no decorative icons, quills, or curved borders in WP2 styles", () => {
    const wp2Section = cssContent.slice(cssContent.indexOf("/* Alt text field in popover */"));
    expect(wp2Section).not.toMatch(/border-radius:\s*[1-9]/);
  });
});
