# Lane notes: rehearsal

Base: `1.0/base` at 09f67282. One item: 77.

Nothing here is VERIFIED. It was built, and tested in the browser version on Linux. It was not run in the Mac app.

## 77 -- Messages with Undo stay longer

State: done.

What changed: a message with an **Undo** button now stays 20 seconds. It was 10. The change is one line, in `stay()` in `src/components/noticeQueue.ts`. `src/App.tsx` is not touched.

### Words for the guides

- User guide, under "Notices": "A message with **Undo** stays for 20 seconds. It waits while the pointer is on one of its buttons or the keyboard is in it, and then has its whole time again."
- Limitations: nothing to add.
- Changelog: "A message with **Undo** now stays for 20 seconds instead of 10, so there is more time to press it."

### Decisions taken

- How long: 20 seconds, the card's recommendation. The other choices were 30 seconds, or until it is closed.
- Which messages: only those with **Undo**. The card's first step allows either every message with a button or only Undo. Its title and its meaning speak of Undo, so the others ("Show in Finder", "Update now", "Get the newer copy" and so on) keep their 10 seconds.
- What follows from it: a later message that is not an Undo waits behind an Undo message for up to 20 seconds, where it was up to 10. The card says so too. An answer to a key press still goes first, and a newer Undo still takes the older one's place.

### Where the code differed from the card

- The card names `tests/motion-notice.spec.ts` only. `tests/notice.spec.ts` also waited for an Undo message to leave by itself, for 12 seconds at most. It would have failed, so its limit is now 22 seconds. Nothing else in that file changed.
- `tests/w07-library-a.spec.ts` (it takes the picture library) waited for an Undo message to leave too, for 18 seconds at most. The card does not name it and the builder missed it; the reviewer found it. Its limit is now 22 seconds. The file is skipped in a plain run: see "Specs".
- Two tests in `tests/motion-notice.spec.ts` looked for the message right after its time. A message that is fading out still counts as seen for a moment, so these two passed on the old 10 seconds as well and proved nothing ("focus inside the notice holds it..." and "a newer Undo notice replaces an older one at once"). Each now waits for the fade to end first, with the file's own `fadesOver`. After that both failed on the old code, as they should.
- `src/components/NoticeSlot.tsx` is in the task's file list. It needed no change: it asks `stay()` for the time.

### Fail-first

The tests were changed first and run on the old code.

`npx vitest run src/components/noticeQueue.test.ts`: 1 failed, 9 passed.

```
× gives a notice its whole time, and a plain one only the time to read it while another waits
AssertionError: expected 10000 to be 20000
❯ src/components/noticeQueue.test.ts:79:20
```

`PLAYWRIGHT_PREVIEW=1 npx playwright test tests/motion-notice.spec.ts`, on the old build: these three failed, because the message had already gone. The refused Undo key failed in the first run. The other two failed in a second run, once they waited for the fade to end (see above).

```
✘ focus inside the notice holds it, and leaving starts a fresh twenty seconds
    Error: expect(locator).toBeVisible() failed -- element(s) not found
✘ a refused Undo key is answered at once, and the Undo offer it stood before comes back whole
    Error: locator.click: Test timeout of 90000ms exceeded -- waiting for the Undo button
✘ a newer Undo notice replaces an older one at once
    Error: expect(locator).toContainText(expected) failed -- element(s) not found
```

The other changed steps in that file (the pointer on Undo, the two that time out after 20.1 seconds) pass on the old code too: a longer wait cannot fail there.

### Checks on the new code

- `npx vitest run src/components/noticeQueue.test.ts`: 10 passed.
- `npm run build`: exit 0.
- `npx vitest run`: 7,101 passed, 1 failed: `src/fonts/fontInfo.test.ts`, the Trebuchet test, which is on the known-failures list.
- `PLAYWRIGHT_PREVIEW=1 npx playwright test tests/motion-notice.spec.ts tests/notice.spec.ts`: 32 passed.
- `tests/w07-library-a.spec.ts`, only its two scenes that wait for the message: one of their pictures failed with the old limit of 18 seconds (the reviewer's run); all four passed with 22. Its other scenes were not run.
- In real time in the browser (the reviewer's run): the message was there at 12 and 19 seconds and gone at 20.1, in light and dark, at 2560 x 1440 and 1280 x 800.
- Not run: the whole browser suite, the web version's tests, and anything in WebKit or the Mac app. The web tests were searched for waits on the old time: none found.

### For a person at a Mac to look at

- Delete a section and leave the mouse alone. The message with Undo should go after about 20 seconds.
- Is 20 seconds too long when another message waits behind it? For example, delete a section and export at once: "PDF exported." comes only after the Undo message has gone or is closed.

### Specs

- `tests/motion-notice.spec.ts`
- `tests/notice.spec.ts`
- `tests/w07-library-a.spec.ts`: a plain run skips it and proves nothing. Run its two scenes with `W07_BASELINE=1 W07_ONLY='^recently-deleted' PLAYWRIGHT_PREVIEW=1 npx playwright test tests/w07-library-a.spec.ts --output <a folder outside the repository>` (about a minute and a half).

### Review

Item 77: Opus 5.6 (claude-opus-5-6), effort xhigh: REJECTED once, for the missed wait in `tests/w07-library-a.spec.ts`; repaired; then ACCEPTED, with nothing left to repair. It ruled that 20 seconds for Undo messages only is right.

### Native

Nothing.

### Window

Nothing: no new dialog, pop-up, menu or side panel.
