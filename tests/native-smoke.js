(async () => {
  const steps = [];
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Breadcrumbs to the harness-owned progress file: a stalled native run then names
  // the step and wait it reached instead of only timing out.
  const mark = (message) => {
    try {
      void window.__TAURI_INTERNALS__.invoke("smoke_progress", {
        message: `${window.__SMOKE_PHASE__} ${Math.round(
          performance.now(),
        )}ms ${message}`,
      });
    } catch {
      /* diagnostics only */
    }
  };
  mark("script start");
  const wait = async (fn, label) => {
    mark("wait " + label);
    for (let i = 0; i < 500; i++) {
      const result = fn();
      if (result) {
        mark("ok " + label);
        return result;
      }
      await delay(40);
    }
    throw Error("Timed out: " + label);
  };
  const step = (name) => {
    steps.push(name);
    mark("step " + name);
  };
  const click = async (text) => {
    (await wait(() => button(text), text)).click();
    await delay(60);
  };
  const input = async (label, text) => {
    const el = await wait(
      () =>
        [...document.querySelectorAll("label")]
          .find((l) => l.textContent === label)
          ?.querySelector("input"),
      label,
    );
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await delay(50);
  };
  // A new project shows every section in one scroll, each with an editor of its own: `writing` names the one meant.
  // A fragment has the page to itself, and its editor names nothing.
  let writing = "Opening";
  const editorNamed = (label) => document.querySelector(`[aria-label="${label}"]`);
  const editor = () => editorNamed(`Writing editor, ${writing}`) ?? editorNamed("Writing editor");
  const { button, type, clickPageView } = nativeHelpers(wait, delay, editor);
  const saved = () =>
    wait(
      () => document.querySelector(".save-status")?.textContent === "Saved",
      "saved",
    );
  // Reports measured geometry so a page-layout failure names its cause instead of
  // only the missing label. DOM readings only; nothing is written to the document.
  const diagnostics = () => {
    const surface = editor();
    const paper = document.querySelector(".editor-paper");
    const paragraph = surface?.querySelector("p");
    const round = (value) => Math.round(value);
    const box = (node) => {
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return {
        width: round(rect.width),
        height: round(rect.height),
        left: round(rect.left),
      };
    };
    const surfaceStyle = surface ? getComputedStyle(surface) : null;
    const paperStyle = paper ? getComputedStyle(paper) : null;
    return {
      viewport: [window.innerWidth, window.innerHeight],
      visibility: `${document.visibilityState} focus=${document.hasFocus()}`,
      mode: document.querySelector(".is-paged")
        ? "pages"
        : document.querySelector(".is-continuous")
          ? "continuous"
          : "unknown",
      pageCountLabel: document
        .querySelector('[aria-label="Page count"]')
        ?.textContent?.trim(),
      surface: surface && {
        scrollWidth: surface.scrollWidth,
        clientWidth: surface.clientWidth,
        scrollHeight: surface.scrollHeight,
        clientHeight: surface.clientHeight,
        box: box(surface),
        height: surfaceStyle.height,
        width: surfaceStyle.width,
      },
      paper: paper && {
        scrollWidth: paper.scrollWidth,
        clientWidth: paper.clientWidth,
        offsetHeight: paper.offsetHeight,
        spacers: document.querySelectorAll(".page-spacer").length,
        box: box(paper),
        width: paperStyle.width,
        minHeight: paperStyle.minHeight,
        pageCount: paperStyle.getPropertyValue("--page-count").trim(),
        pageWidth: paperStyle.getPropertyValue("--page-width").trim(),
        contentWidth: paperStyle.getPropertyValue("--content-width").trim(),
        contentHeight: paperStyle.getPropertyValue("--content-height").trim(),
        footnoteReserve: paperStyle
          .getPropertyValue("--footnote-reserve")
          .trim(),
      },
      paragraph: paragraph && {
        rects: [...paragraph.getClientRects()].map((rect) => [
          round(rect.left),
          round(rect.top),
          round(rect.width),
        ]),
      },
    };
  };
  let diagnosticProfile;
  try {
    await wait(() => document.querySelector(".app"), "application mounted");
    diagnosticProfile = await window.__TAURI_INTERNALS__.invoke(
      "diagnostic_profile_identity",
    );
    if (
      diagnosticProfile.appIdentifier !== "com.folio.smoke" ||
      diagnosticProfile.protocol !== "d1-profile-isolation-v1" ||
      diagnosticProfile.dataStoreIdentifier !== window.__SMOKE_DATA_STORE_ID__ ||
      !diagnosticProfile.activeDataStoreIdentifiers.includes(
        window.__SMOKE_DATA_STORE_ID__,
      )
    ) {
      throw Error("Native smoke app or isolated WebKit profile identity mismatch");
    }
    localStorage.setItem("personal-word.restoreTabs", "true");
    if (window.__SMOKE_PHASE__ === "1") {
      if (!button("Start new project")) {
        // The sidebar title renames in place; the Projects tab goes back.
        await click("Projects");
      }
      await click("Start new project");
      await click("Blank");
      await input("Project title", "Native durability check");
      await click("Create");
      await saved();
      step("native project creation");
      await type("Acknowledged SQLite checkpoint.");
      await saved();
      step("acknowledged native checkpoint");
      await type(
        "Native page flow keeps the same editor and document. ".repeat(300),
      );
      const clickPageToggle = async () => {
        await clickPageView();
        mark("page toggle clicked");
      };
      const paged = () => document.querySelector(".editor-viewport.is-paged");
      const continuous = () => document.querySelector(".editor-viewport.is-continuous");
      // A new project opens in Page view, so the first toggle turns it off and the second on again.
      await wait(paged, "new project opens in page view");
      await clickPageToggle();
      await wait(continuous, "page view turned off");
      await clickPageToggle();
      await wait(paged, "page view mode");
      // Pages stack vertically: the long paragraph runs down past page 1, so
      // the paper grows taller than one page (it is not split into columns).
      await wait(() => {
        const paper = document.querySelector(".editor-paper");
        const height = parseFloat(
          paper ? getComputedStyle(paper).getPropertyValue("--page-height") : "",
        );
        return height > 0 && paper.offsetHeight > 2 * height;
      }, "native vertical pagination");
      const pageCount = () =>
        document.querySelector('[aria-label="Page count"]')?.textContent;
      for (let i = 0; i < 75 && !/of [2-9]/.test(pageCount() ?? ""); i++)
        await delay(40);
      const count = pageCount();
      mark("page count " + count);
      if (!count || !/of [2-9]/.test(count))
        throw Error(
          "Native page count did not reflect overflowing text: " +
            count +
            " " +
            JSON.stringify(diagnostics()),
        );
      await clickPageToggle();
      await wait(continuous, "continuous view");
      step("native WebKit vertical pages and continuous toggle");
      await type("Original prose kept for a fragment.");
      await wait(
        () => document.querySelector('[aria-label="New section"]'),
        "new section",
      );
      document.querySelector('[aria-label="New section"]').click();
      await input("Title", "Second section");
      await click("Save");
      writing = "Second section";
      await type("Second section survives switching.");
      writing = "Opening";
      await click("Opening");
      await wait(
        () =>
          document.querySelector(".entry-row.selected .entry-main span")?.textContent === "Opening" &&
          editor()?.textContent === "Original prose kept for a fragment." &&
          editorNamed("Writing editor, Second section")?.textContent === "Second section survives switching.",
        "rapid section switch",
      );
      step("rapid edit and section switch");
      const el = editor();
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
      await delay(100);
      (await wait(() => document.querySelector('button[data-toolbar-button="fragments"]:enabled'), "Move to Fragments")).click();
      await wait(
        () => !editor()?.textContent.includes("Original prose"),
        "cut",
      );
      await click("Original prose kept for a fragment.");
      await wait(
        () => editor()?.textContent.includes("Original prose"),
        "fragment",
      );
      // The prose is typed back into Opening so that the snapshot holds it.
      await click("Opening");
      await wait(
        () => !editor()?.textContent.includes("Original prose"),
        "opening after cut",
      );
      await type("Original prose kept for a fragment.");
      await saved();
      step("fragment extraction");
      (await wait(() => document.querySelector('button[aria-label="Snapshot"]'), "Snapshot")).click();
      await input("Snapshot name", "Native milestone");
      await click("Save");
      await wait(
        () => !document.querySelector('[role="dialog"]'),
        "snapshot saved",
      );
      step("named snapshot");
      await type("Rapid final text must survive native quit.");
      await saved();
      step("typed immediately before quit");
    } else if (window.__SMOKE_PHASE__ === "2") {
      await wait(
        () =>
          editor()?.textContent.includes(
            "Rapid final text must survive native quit.",
          ),
        "reopened latest writing after normal quit",
      );
      step("normal quit and reopen preserved the latest saved edit");
      await type("Acknowledged SQLite checkpoint.");
      await saved();
      // The status can still read "Saved" from the previous save, so give the
      // 250 ms trailing debounce time to commit this checkpoint before the
      // journaled edit below deliberately stays unsaved.
      await delay(600);
      step("acknowledged SQLite checkpoint before deliberate kill");
      await type("Journaled recovery after deliberate kill.");
      step("queued recovery journal edit before deliberate kill");
    } else {
      await wait(
        () =>
          editor()?.textContent.includes(
            "Journaled recovery after deliberate kill.",
          ),
        "journal recovery after deliberate process termination",
      );
      step("forced restart recovered the journaled edit");
      await saved();
      await click("Snapshots & history");
      await wait(
        () => document.querySelector(".version-item"),
        "snapshot list after forced restart",
      );
      document.querySelector(".version-item").click();
      await wait(() => button("Restore this version"), "snapshot preview");
      await click("Restore this version");
      await wait(
        () =>
          editor()?.textContent.includes("Original prose kept for a fragment."),
        "snapshot restoration",
      );
      await saved();
      step("snapshot restoration after forced restart");
    }
    await window.__TAURI_INTERNALS__.invoke("smoke_report", {
      report: {
        ok: true,
        phase: window.__SMOKE_PHASE__,
        steps,
        diagnosticProfile,
        diagnostics: diagnostics(),
      },
    });
  } catch (error) {
    await window.__TAURI_INTERNALS__.invoke("smoke_report", {
      report: {
        ok: false,
        error: String(error),
        steps,
        diagnosticProfile,
        diagnostics: diagnostics(),
        body: document.body.innerText.slice(0, 2000),
      },
    });
  }
})();
