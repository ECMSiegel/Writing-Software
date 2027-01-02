# Portable UI style guide

Give this whole file to a coding agent working on a different app, in any stack. It describes the look, the rules and the behaviour of a desktop app whose interface is calm, flat and typographic. Follow it for all interface chrome (menus, bars, lists, panels, dialogs, settings). It does not govern the content the user is working on; leave that alone. Values are given as CSS; translate them to your stack's equivalent but keep the numbers.

Taken from Writing Software's source and design system as of 31 December 2026 (0.8.0 and the web launch work).

## 1. Character

The app feels like a quiet sheet of paper with a few well-set lines of type around it. Surfaces are flat and square-cornered, separated by one-pixel hairlines rather than boxes, fills or shadows. Emphasis comes from text weight and colour, never from painted rectangles behind things. Controls are mostly plain words and thin icons; the interface recedes so the user's content is the loudest thing on screen. Motion is short, small and only there to explain a change. It avoids decoration of any kind: no gradients, no rounded cards, no coloured highlight boxes, no mascots or illustrations, no slogans, no heavy footer or status strips, no helper captions under controls.

## 2. Principles

1. **One rule per behaviour.** Hover, focus, pressed, selected and disabled each have exactly one definition, written once, applied to everything of that kind. A new button, link, tab or menu row should get the correct look with no new CSS.
2. **Everything stands on a named line.** Before laying out a window, write down its lines: left edge, column edges, right edge, and the centre line of each header row. Everything visible starts, ends or is centred on one of them. Anything that does not is named, with its reason. A box that stops 63 px short is as wrong as one that stops 3 px short.
3. **Spacing belongs to the layout, not to components.** A handful of shared layout pieces own all margins, padding, gaps and row heights (section 4).
4. **Nothing decorative.** If an element carries no information or action, remove it, and do not fill the space with another ornament.
5. **State is shown by weight and colour, not by fills.** Hover, keyboard focus and selection never paint a background box. The only permitted fills are a primary button, a destructive primary button, the open tab's surface and a checked checkbox. Any new fill needs a written justification.
6. **Nothing moves its neighbours.** Hover, focus and selection never change layout.
7. **Every hover has a keyboard path.** Anything revealed on hover also appears on keyboard focus.
8. **A key never animates what moves or grows.**
9. **Animate only `transform`, `opacity`, `clip-path` and `visibility`**, with a named duration and easing.
10. **Respect the system.** Light and dark follow the operating system live. Reduced motion is honoured everywhere. Text contrast is at least 4.5:1 (3:1 for icons and borders).
11. **Use tokens, not literals.**
12. **Quiet by default, loud once.** Spend emphasis in one place per screen. If a control needs a sentence explaining it, redesign the control.
13. **Undo over confirm.** A destructive action is undoable where it can be (a notice with **Undo**), and confirmed only where it cannot.
14. **Nothing is saved by looking.** Scrolling, resizing, hovering, measuring or an automatic layout change never writes to the user's file or to a saved preference.
15. **Honest hints.** Show a shortcut only where it really works, and follow the user's rebinding.

## 3. Tokens

The single source of design values. Dark values must be identical in the OS-media block and the explicit-theme block (test for parity). Explicit Light overrides the OS dark setting.

```css
:root {
  color-scheme: light dark;

  /* Surfaces and text (light) */
  --paper: #ffffff;        /* main surface, popovers, dialogs */
  --surface: #f5f5f7;      /* panel surface */
  --sidebar: #eeeff2;
  --line: #dcdde2;         /* every hairline, border and divider */
  --text: #242428;
  --muted: #6c6c74;        /* secondary text, resting icons, resting list rows */
  --selection: #dceaff;    /* text selection */
  --shadow: #00000018;
  --accent-plain: #0069d9;
  --accent: var(--accent-plain);
  --danger-plain: #b42318;
  --danger: var(--danger-plain);
  --primary-fill: #0069d9;  /* the main start button keeps this in light and dark */

  /* Type. --type-scale lets a user "look" enlarge type; 12 px is the floor. */
  --type-scale: 1;
  --type-small: max(12px, calc(12px * var(--type-scale)));   /* metadata, help, compact controls */
  --type-body: max(12px, calc(13px * var(--type-scale)));    /* root text, normal controls */
  --type-large: calc(15px * var(--type-scale));              /* larger controls, panel titles */
  --type-title: calc(19px * var(--type-scale));
  --type-display: calc(28px * var(--type-scale));            /* page and dialog headings */
  --ui-font: -apple-system, BlinkMacSystemFont, sans-serif;  /* system by default; user may change it */

  /* Spacing: the only margins, paddings and gaps (0-3 px nudges allowed) */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px;
  --space-4: 16px; --space-5: 24px; --space-6: 32px;

  /* Sizes. --density lets a user "look" tighten or loosen rows. */
  --density: 1;
  --control-height: 32px;
  --bar-height: 40px;
  --row-height: calc(32px * var(--density));
  --row-height-compact: calc(28px * var(--density));  /* rows inside panels */
  --slot: 24px;               /* an icon button's box */
  --slot-toolbar-w: 28px;
  --edge: var(--space-4);     /* inset where text and icon ink start */
  --edge-main: var(--space-5);
  --icon-size: 16px;
  --icon-chevron: 14px;
  /* Radius: none. Only true circles (a status dot) use 50%. */

  /* Stacking: any z-index of 10 or more is one of these */
  --layer-card: 39;  --layer-bar: 40;  --layer-popover: 45;
  --layer-overlay: 60;  --layer-modal: 70;  --layer-modal-over: 71;

  /* Elevation: flat page, and one level of lift */
  --elevation-page: var(--paper);
  --elevation-surface: var(--surface);
  --elevation-raised: var(--paper);          /* menus, popovers, floating cards */
  --shadow-raised: 0 6px 18px var(--shadow);

  /* Motion */
  --duration-press: 80ms;  --duration-fast: 120ms;
  --duration-base: 180ms;  --duration-morph: 220ms;   /* nothing runs longer */
  --ease-out: cubic-bezier(0.2, 0, 0, 1);             /* entering, hover */
  --ease-in: cubic-bezier(0.4, 0, 1, 1);              /* exiting */
  --ease-spring: cubic-bezier(0.34, 1.4, 0.64, 1);    /* size changes only */

  /* States */
  --focus-ring: 2px solid var(--accent);
  --focus-offset: 1px;
  --disabled-opacity: 0.65;
  --emph-bold: 0.3px;

  --tip-width: 320px;

  font-family: var(--ui-font);
  font-size: var(--type-body);
  color: var(--text);
  background: var(--paper);
  font-synthesis: none;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --paper: #202023; --surface: #28282c; --sidebar: #252529; --line: #404046;
    --text: #ededf0; --muted: #a5a5af; --accent-plain: #64a8ff;
    --selection: #263e5d; --danger-plain: #ff958d; --shadow: #00000055;
  }
}
:root[data-theme="dark"] {   /* the same values again */
  color-scheme: dark;
  --paper: #202023; --surface: #28282c; --sidebar: #252529; --line: #404046;
  --text: #ededf0; --muted: #a5a5af; --accent-plain: #64a8ff;
  --selection: #263e5d; --danger-plain: #ff958d; --shadow: #00000055;
}
:root[data-theme="light"] { color-scheme: light; }

/* Optional "Color" palette. Plain (default) keeps the tokens above. Same dark-parity rule. */
:root[data-palette="color"] {
  --accent: #0062cd; --accent-fill: #0072ef; --on-accent: #ffffff;
  --danger: #cc0a00; --danger-fill: #ed0d00; --success: #1e7434; --warning: #7b6300;
}
:root[data-palette="color"][data-theme="dark"] {
  --accent: #41a0ff; --accent-fill: #0074e8; --on-accent: #ffffff;
  --danger: #ff6d65; --danger-fill: #ec0d00; --success: #30d158; --warning: #ffd60a;
}
```

Section and folder tints in the Color palette are eight swatches (red, orange, yellow, green, teal, blue, indigo, purple):

| | Red | Orange | Yellow | Green | Teal | Blue | Indigo | Purple |
|---|---|---|---|---|---|---|---|---|
| Light | `#cc0b00` | `#955600` | `#7b6300` | `#1e7434` | `#1e6f7e` | `#0062cd` | `#5654d6` | `#9a28d4` |
| Dark | `#ff665d` | `#ff9f0a` | `#ffd60a` | `#30d158` | `#40c8e0` | `#41a0ff` | `#918fee` | `#ca75f4` |

- **Type.** Every interface font stack reads `var(--ui-font)`. Use tabular figures where a number changes in place.
- **Colour.** Accent is for focus, the on state, primary actions and drop or insertion lines, never large areas. Danger is red text, never a red box unless it is a destructive primary. No pure black text. Meaning never depends on colour alone.
- **Separators** are exactly one pixel of `--line`, drawn as their own element, not as a neighbour's border.
- **Shadows** only on raised things: menus, popovers, floating cards, dialogs (`0 20px 80px var(--shadow)` over a `--shadow` backdrop with a 3 px blur).

## 4. Layout

**Shared pieces.** Write these once and build every surface from them. A component never sets its own margin, padding, gap or height; if a piece is missing, add it to the shared file. Count the exceptions per stylesheet and let the count only go down.

| Piece | What it does |
|---|---|
| Bar (and compact, wrapping, main-inset variants) | A horizontal strip at `--bar-height`, inset by `--edge` |
| Stack, cluster, row | Vertical group, tight horizontal group, list line at `--row-height` with a label that takes the slack and a trailing group |
| Panel, menu | A panel has `--space-3` padding and compact rows; a menu has `--control-height` rows and `--edge: --space-3` |
| Slot | A 24 px icon box (28 x 32 in a toolbar); a "flush" variant pulls the icon's ink onto the edge line |
| Field row | A name and its control; the control moves under the name when there is no room. In a list of them, all break together under 22em |
| Tick row | One checkbox row, shared by every checklist |
| Fold section | A collapsible heading: the whole row is the button, a 14 px chevron follows the name; folds never nest inside a fold of the same look |
| Choice list | Named things, each with its actions, in a dialog |
| Two columns | Appear only when the container itself is at least 992 px wide; a group is never split |
| Panel body | The scrolling part of a docked panel, under a title that stays put |
| Quiet note | The one muted sentence |

**Fitting the window.** Work out from real widths what gives way, in one fixed order (for a document app: wide comment cards, then slim cards at 240 px, then the sidebar tucks, then the side panel narrows to no less than 260 px, then the page shrinks to no less than 85 percent). Everything comes back by itself. Nothing is saved, and the app never closes something the user asked for. On a very wide window the bars share one centred working column.

## 5. Components and patterns

**Toolbar.** One row, icons only at every width, each with an accessible name that includes its shortcut ("Bold (Cmd+B)"). Groups abut with no gap; a 1 px divider (16 px tall, 4 px each side) marks each boundary. Icons rest in `--muted`, go to `--text` on hover and `--accent` when on (`aria-pressed`). When the bar is too narrow, whole groups move into a More menu in a fixed order; the essential ones never move. Dropdowns on the toolbar have no box (in forms and dialogs they do). The whole bar is one Tab stop: Left, Right, Home, End move along it. The user may hide and reorder groups.

**Buttons.** Transparent, square, no border, `--space-2` between icon and label. Name the action ("Start new project"), never "OK". A button that opens something ends in "..."; one that does its job at once does not. In settings, opening actions are quiet accent-coloured text buttons (red for destructive) and immediate actions keep a 1 px boxed button.

**Primary button.** The only strongly filled control: accent fill, white text, 12 px, weight 500, padding `--space-3 --space-4`, brightness 0.95 on hover and 0.88 pressed. At most one per view, last in its row.

**Icon buttons.** 16 px Lucide-style icons at the default 2 px stroke. The hit area is at least 24 x 24 px, made by a centred pseudo-element, not padding. Nudge visibly off-centre icons with a `translate()` on the icon.

**Menus, dropdowns, popovers.** One shared popover component. Raised surface, 1 px border, shadow, square. Opens 2 px below its trigger, flips up or to the right edge to stay inside the window and its scrolling container (long labels wrap when capped). Opening grows it by `clip-path` with a surface fade (`--duration-base`); closing is `--duration-fast`; reopening mid-close reverses from the current frame. Items are opaque from the first frame; a fresh opening may stagger them by transform only (15 ms each, delay capped at 90 ms). The highlighted row gets the text emphasis, no box; a chosen row gets a tick. Shortcuts sit right-aligned, muted. Arrows, Home, End move; Escape closes and returns focus. Menus size to their content, at most 320 px wide. A menu may "morph": grow out of its trigger and cover it.

**Right-click menu.** The same rows, at the pointer (Shift+F10 opens it below the row), kept 8 px inside the window, each row with a 16 px icon column. Destructive rows are red. Where the system's own menu is more useful (a text field, plain text with nothing selected), leave it.

**Command palette.** Raised and non-modal, 12vh from the top, `min(560px, 100vw - 48px)` wide, at most `min(420px, 70vh)` tall. A search field over a grouped list with shortcuts at the right. Enters in 180 ms and leaves in 120 ms, moving 8 px with opacity.

**Tips.** One shared tip component, never the platform's `title` attribute. Shows after 500 ms of pointer rest and at once on keyboard focus; only when a name is cut off, except on icon-only controls and setting explanations, which always have one. At most 320 px wide, muted small text. Escape hides it before it does anything else.

**Notices.** Bottom right, 16 px in, at most 360 px wide, `--line` box, one at a time; only its buttons take the pointer. It moves up rather than cover a footer, a panel or the text. While a dialog is open it waits, uncounted, and the dialog reports its own result in one quiet line. A notice with a button stays longer than one without; a newer Undo replaces an older one. A failure that must not be missed (a failed save) is a banner with danger-coloured text instead.

**Dialogs.** One frame component. Widths: 420 px; 560 px for a question with two or more answers (620 px with four); two large sizes for settings (920 px, 1240 from a 1500 px window) and previews (up to 1500 px). Always one X at top right, level with the logo, its ink on the content edge; never a bottom "Close". `--paper`, 1 px border, `--space-6` padding, title at `--type-display`, with a small muted logo mark above it. Answers are right-aligned: Cancel first, the filled button last. Escape closes; focus returns to the opener. Large windows are held by their top edge so they do not jump as content changes, and only the body scrolls.

**Settings.** One large window with a tab strip that stays put; only the chosen tab scrolls, and a group's name sticks at the top while it does. A search box sits in the header. Two columns when there is room. Each field is a fixed-width name column (243 px) and a 300 px control column; in a phone-width window the control goes under the name. Every control is `--control-height`. Reset appears only on hover or focus of its row, keeps its room at rest, and stays reachable by Tab. Small choices are segmented rows. A setting's name may carry a one or two sentence explanation in a tip. Each setting is declared once, with a default that matches today's behaviour.

**Tabs.** Muted text; the chosen tab is weight 600 in accent with a 1 px accent underline, no fill. Reserve the bold width with a hidden copy of the label so nothing shifts.

**Document tabs** (open files across the top). Separated by 1 px rules, at most 220 px wide, names ellipsize. The open one takes the `--paper` surface.

**Sidebars and lists.**
- Rows: 16 px icon, `--space-2`, one line of label that ellipsizes. Labels of all row types start at the same x. A nested row steps in one level.
- Rows are weight 400 and `--muted` at rest; `--text` on hover, keyboard focus or when open. Never bold, never filled.
- Section headings are 13 px at weight 500; the heading of the section holding what is on screen is 700 in `--text`, and in Color its icon keeps the section tint.
- Heading order: name, add button (on hover or focus; always shown on the main content sections), chevron, with all chevrons in one column.
- Each section is one Tab stop: arrows move within it; Right and Left reach a row's own buttons.
- Fixed destinations sit in rows at the bottom of the window, each under a 1 px rule, and can be reordered. A row that switches something on (comments) is a pressed button with a muted count, not a page.
- Search field: icon-only clear button, hidden until there is text; Escape clears, then returns focus to where it was.
- Minimum width 190 px. Width is a global setting.
- Reordering: 5 px of movement starts a drag; the row follows by `translateY`, neighbours step aside by transform, a 2 px accent line marks the landing spot, no shadow or scale. A dropped row settles in 120 ms. Option+Up and Option+Down move the focused row at once and announce "Moved <name> to position N of M".
- Optional line rail: one 2 px line per item at a 12 px pitch (6 px idle, 12 px open elsewhere, 16 px and accent when active). It magnifies toward the pointer, is one Tab stop, and has no preview pop-up.

**Side panels.** A docked panel has a fixed title row and a scrolling body. A tool for the whole document (page setup) takes the panel's place, and closing it brings back what was there.

**Comment cards** (if your app has them). Beside the content, `--paper` with a 1 px border and no shadow; the chosen card has a text-colour border. Highlights show only while comments are on.

**Resize edges.** Paint nothing on hover or drag; only the cursor changes. 6-7 px hit area, `role="separator"`, arrow keys move it, focus ring for keyboard only.

**Floating panels.** Never over the user's content: use them only in margins wide enough, otherwise show the docked panel. A floating list of text has no background or shadow; a floating card with inputs is a raised surface, 280-360 px wide.

**Selection controls.** Toggles and segmented choices: weight 600 plus accent. Checkboxes: square 14 px, 1 px muted border, accent fill with a paper tick. Sliders: a 1 px line track and a square accent thumb. Style every native control, or do not show it.

**Text fields.** 1 px `--line` box, muted border on hover. Focus is a 1 px accent bottom edge instead of the ring. Placeholders are muted.

**Focus ring.** `2px solid var(--accent)`, offset 1 px, on `:focus-visible` for every other control. Draw it inside where a container clips (tabs, sidebar rows). Never remove an outline without replacing it.

**Disabled.** Opacity 0.65, default cursor, no hover or press.

**Drop targets.** A 1 px inset outline (accent if accepted, red if not) with a one-line label giving the reason. No dimming, no movement. Always offer a real button that does the same.

**Scroll regions.** Panels, menus, lists, dialogs and the content views hide the scrollbar. Panels and lists fade a cut edge over 16 px with a `mask-image`; framed surfaces (dialogs, menus) and document pages get no fade. Drop the fade while a menu is open inside.

**Empty states and status.** Short plain text, display size for a page heading, no illustration. Footers have a 1 px rule above, `--control-height`, muted 12 px text.

## 6. Interaction and motion

**Text emphasis (the one hover and focus rule).** Every control that shows text gets it on hover, keyboard focus and as the highlighted menu row: `text-shadow: var(--emph-bold) 0 0 currentColor`. It reads as slightly bolder without changing any width. Do not use `-webkit-text-stroke` (WebKit blurs it on 1x screens), do not grow text, and do not use a real weight change. On a row with something at the right (a shortcut, a date), apply it to the label only. The user's own content is never emphasised.

**Icon-only controls** change colour instead. Two exceptions:
- **Toolbar dock.** The icon nearest the pointer grows to 1.5 times, neighbours on a cosine curve out to 84 px. Draw the artwork at 24 px and scale it down to 16 px at rest so the peak is sharp. Only the icon's transform changes. A keyboard-focused icon goes to 1.5 (neighbours 1.25, 1.1) instantly. Off under reduced motion and touch.
- **Standalone action icons** grow 25 percent on hover and focus, the icon only.

**Press.** Buttons, links, tabs and rows scale to 0.99 over `--duration-press`.

**What animates** (pointer only): menu and panel openings, small slides (16 px at most), the two icon magnifications, press, drag following, a notice fading (120 ms), a leaving side panel (120 ms), a folding list closing its gap (120 ms), a hidden sidebar waiting 300 ms before it leaves. Every animation can be reversed mid-way from its current frame.

**What never animates:** colour changes, text weight, layout properties, selection (nothing slides between choices), resize edges, keyboard reordering, and anything a key press moves or grows. The written exceptions: a popover a key opens still grows, and a button worked by Space keeps its press. Track in one place whether the last input was pointer or key.

**Reduced motion.** Remove all transitions and smooth scrolling, create no scripted animations, drop both magnifications. The text emphasis stays.

**Keyboard.**
- Real buttons and links only. Every icon-only control has an accessible name.
- Each list or bar is one Tab stop with arrow keys inside; Tab always leaves it.
- Escape closes the topmost thing and returns focus to its opener.
- A sticky bar or heading never covers the focused control (scroll padding).

## 7. Never

- Never paint a box behind a hovered, focused or selected item.
- Never add a second hover style, scale or weight rule.
- Never let hover, focus or selection move or resize a neighbour.
- Never let a component set its own spacing.
- Never leave something off the window's lines without naming why.
- Never round corners (except true circles), use gradients, or shadow a flat surface.
- Never add decoration, slogans, heavy footer strips or helper captions under controls.
- Never animate `all`, layout or colour, or anything over 220 ms.
- Never use `title` tooltips, unstyled native controls or a bottom "Close" button in a dialog.
- Never go below 12 px type or 4.5:1 text contrast, or use pure black text.
- Never hardcode a value that has a token.
- Never overlap the user's content with a floating panel.
- Never destroy without Undo or confirmation.
- Never show a shortcut that is not installed.
- Never rewrite punctuation or text inside the user's content, citations, code or file paths.

## 8. Writing style for interface text

- **Sentence case** everywhere. Small group labels may be uppercase, muted, 12 px, with 0.04em spacing.
- **Buttons name the action** with a verb and a thing: "Take snapshot", "Delete source".
- "..." after a label means it opens something; "…" means truncated or in progress ("Saving…").
- **`--` (two hyphens)** is the dash separator.
- No helper text under controls: use a placeholder, an inline error or a tip. One muted line is allowed where a fact would otherwise surprise.
- Errors say what happened and what was refused, inline.
- Dates read "Dec 12, 2026" (with time, "Dec 12, 2026, 7:19 PM"), never seconds.
- Pick one spelling (Writing Software uses British, keeping the platform's own words such as "Minimize").
- Calm and factual.

## 9. How to check your work

By eye, in light and dark, with and without reduced motion:

1. Look at a picture of the **whole window**, at a very large size and at the smallest. Follow each line from top to bottom. Compare with the picture from before.
2. Do it in every state that changes layout: each tab; empty, one item, many; a long name; Reset or an error showing; the largest text.
3. If you can, automate it: a test that takes everything visible and fails when something stands off the window's named lines. A test of only the lines you thought of will pass on a broken window.
4. Hover and Tab across every control: one cue, no neighbour moving, focus always visible, Escape returns focus.
5. No fills beyond the permitted ones, no rounded corners, no shadows on flat things.
6. Open menus near every edge: inside the window, opaque from the first frame.
7. Reduced motion: everything still makes sense. A key press animates nothing.
8. Search stylesheets for literal spacing, literal colours outside tokens, `transition: all` and extra hover rules.
9. A browser engine passing is not proof for another. Check in the engine you ship on.

## 10. Specific to a document editor (adapt or drop)

- The document's typography and page colour are set separately and interface styling never touches them.
- Page view draws real sheets on a "desk" colour (dark mode: page `#232327`, desk `#161618`); continuous view is a plain column.
- Optional top and side rulers with keyboard-operable margin markers.
- Focus mode dims the text around the current paragraph or sentence and slides the toolbar away, reserving its space so text never moves.
- Split view: up to three panes, one shared toolbar, 1 px dividers, a header and footer per pane.
- Do not promise that on-screen pages match exported pages if different engines draw them.
