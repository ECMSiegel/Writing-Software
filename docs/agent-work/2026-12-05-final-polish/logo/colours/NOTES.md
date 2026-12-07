# Colours for the mark, and the top-left logo -- chosen: icon set A, top-left logo 4 (see Result below)

The mark is 18a (`../mark.svg`, chosen by the owner on 2026-12-06). The owner said "Yes, draw
colours" the same day. This is the picture work of plan card FP04, done early at the owner's word;
the board task for FP04 (T515) has not been claimed.

## Pictures

- `icon-colours.png` -- today's icon and seven colour sets (A to G), large.
- `icon-on-the-dock.png` -- the same eight on a light and a dark desktop strip, at 128, 64 and 32 px.
- `top-left-logo.png` -- four ways to do the logo at the top left of the Projects page, light and dark.
- `icon-A.svg` to `icon-G.svg` and `.png` -- each set at 1024 px. The letters are plain outlines.
- `gen.js` -- how they were made (`node gen.js <outdir>` from the project folder, then
  `../round1/tools/shot.js` for the pictures).

Every icon sits on the same tile as today's icon (a 64 px margin, 896 px wide, corner radius 176
of 1024), so the sizes compare fairly.

| Set | Tile | W | S | Why it is here |
|---|---|---|---|---|
| A | navy #0a1a4a | white | white | the owner's reference |
| B | white | navy | navy | the reverse |
| C | near-black #171719 | white | white | the app's own ink colour (today's P) |
| D | white | near-black | blue #0069d9 | today's icon colours carried over |
| E | blue #0069d9 | white | white | the app's button blue |
| F | navy | white | light blue #64a8ff | two-tone on navy |
| G | near-black | white | light blue #64a8ff | two-tone on black |

## What the pictures show

- On a dark desktop the navy tile (A, F) dims and the near-black tile (C, G) almost merges with
  the dock; the letters still read. On a light desktop the white tiles (B, D) lose their edge,
  as today's icon does.
- E is the only tile that keeps its edge on both. It is also the most ordinary: a blue square
  with white letters is what many app icons look like.
- In F and G the light-blue S separates the two letters at 32 px better than one colour does.
- D keeps a link to today's icon, so the change of name does not also look like a change of app.

## Top-left logo

1. Words alone, "Writing Software" in Futura (what the app does today with the old name).
2. A small copy of the icon (navy tile), then the words. In the dark theme the navy tile nearly
   vanishes against the page.
3. The two letters with no tile, in the text colour, then the words. Adapts to light and dark.
4. The two letters alone, no words.

The backdrop is the project's own demo screenshot of the Projects page
(`docs/evidence/readme/gallery/13-projects-outline-*.png`, demo data); the old name is covered and
the new logo is drawn in the `.brand` style from `src/styles.css` (Futura, 19 px, weight 600,
letter-spacing -0.3 px). A check drew "Personal Word" the same way first and it landed on the real
one. These are mock-ups, not the running app, drawn at ordinary (not Retina) sharpness.

## Recommendation

- Icon: A (the reference navy). F if a little colour is wanted; it is A with a light-blue S.
- Top left: 1, words alone. It is the plan's default and the quietest. 3 if the mark should
  appear inside the app.

## Limits

- Pictures made in a browser. The dock strips are drawn, not a real Dock, and macOS adds its own
  shadow under icons.
- The real icon files (`src-tauri/icons/`, `app-icon.svg`) are untouched; plan task FP40 builds
  whatever is chosen.

## Result (owner, 2026-12-06, by buttons)

- Icon: **A** (navy, white letters).
- Top-left logo: **4** (the two letters alone in the text colour, no words).

Status: CLAIMED (chosen from browser pictures; not built into the app, not seen in a real Dock).
