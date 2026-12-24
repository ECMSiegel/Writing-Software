// The one fixed template (cards TY-6 to TY-11). The document is DATA: every user string is passed to
// a Typst function as a value and is never turned into markup (no running of text as code, no
// file access, no packages, no markup built by joining strings). Lengths in the JSON are points.
#let doc = json("/doc.json")
#let S = doc.settings
#let size = S.fontSize * 1pt

// Page numbers, header text and footer text, as today's exporter draws them (`pageLabel.ts`,
// `labels.ts`). Pages are counted by the page's own place in the file, so nothing depends on a
// counter being updated before a header runs: the pages before the one that holds the
// `<body-start>` marker are the front matter (roman numerals), the body restarts at 1, and a
// Chicago-style title page is not counted. A label is the number ("page 3 of 12" counts body pages
// and ends at the number the last page shows). The header words are at the top of the page.
#let N = S.numbers
#let title-first = doc.layout.titlePageFirst
#let show-number = N.at("show")
#let v-pos = N.position.split("-").at(0)
#let h-pos = N.position.split("-").at(1)
#let h-align = (left: left, center: center, right: right).at(h-pos)
#let front-pages() = {
  let marks = query(<body-start>)
  if marks.len() > 0 { marks.first().location().page() - 1 } else { 0 }
}
// The number page `p` (1-based) shows, and whether it is a body page.
#let page-number(p, front) = {
  if front > 0 and p <= front {
    (n: numbering("i", p), body: false)
  } else if front > 0 {
    (n: str(p - front), body: true)
  } else {
    (n: str(if title-first { p - 1 } else { p }), body: true)
  }
}
// The first page carries no label and no footer text on a title-page layout or when the writer asks.
#let unlabelled(p) = p == 1 and (title-first or N.firstDifferent)
#let page-label(p) = {
  if not show-number or unlabelled(p) { return none }
  let front = front-pages()
  let here = page-number(p, front)
  if N.style == "n-of-total" and here.body {
    "page " + here.n + " of " + page-number(counter(page).final().first(), front).n
  } else {
    here.n
  }
}
// Labels sit in the top or bottom margin at one of the three places; 10 pt, on the line today's
// exporter uses (half way down the margin). The header words are at the top wherever the number is:
// one line with a number that is at the top, otherwise alone at `band.side`.
#let header-content() = context {
  let p = here().page()
  let words = if unlabelled(p) { "" } else { N.headerText.trim() }
  let number = if v-pos == "top" { page-label(p) }
  let parts = (words, number).filter(x => x != none and x != "")
  let side = N.at("band", default: (side: if v-pos == "top" { h-pos } else { "left" })).side
  if parts.len() > 0 {
    place(bottom + (left: left, center: center, right: right).at(side), text(size: 10pt, parts.join(" ")))
  }
}
// Footer text: bottom margin, at the left, or at the right when the number is at the bottom left; it
// may use 40% of the line when the number is below too, and wraps instead of being cut short.
#let footer-content() = context {
  let p = here().page()
  let l = page-label(p)
  if v-pos == "bottom" and l != none { place(top + h-align, text(size: 10pt, l)) }
  let foot = N.footerText.trim()
  if foot != "" and not unlabelled(p) {
    let number-below = show-number and v-pos == "bottom"
    let side = if number-below and h-pos == "left" { right } else { left }
    place(top + side, block(
      width: if number-below { 40% } else { 100% },
      align(side, text(size: 10pt, foot)),
    ))
  }
}

// Layouts (D12): a name maps to a function returning the arguments of the page rule; `layout.id` in
// the data picks one. "apa" (AP-21) has the same page: the number sits where the project's settings
// put it, on every page (the data says the first page is not a title page left unnumbered).
#let default-layout = () => (
    width: S.paper.width * 1pt,
    height: S.paper.height * 1pt,
    margin: (
      top: S.margins.top * 1pt,
      right: S.margins.right * 1pt,
      bottom: S.margins.bottom * 1pt,
      left: S.margins.left * 1pt,
    ),
    header: header-content(),
    footer: footer-content(),
    header-ascent: calc.max(0pt, S.margins.top / 2 * 1pt - 12pt),
    footer-descent: calc.max(0pt, S.margins.bottom / 2 * 1pt - 8pt),
  )
#let layouts = (default: default-layout, apa: default-layout)
#let apa = doc.layout.id == "apa"
#let layout = layouts.at(doc.layout.id, default: layouts.default)

#set document(title: doc.meta.title)
#set page(..layout())
// A line box is exactly 1 em tall (0.8 em above the baseline, 0.2 em below), so one line takes
// font size times line spacing once the leading is added. Orphan and widow costs as in the trial.
#set text(
  font: (S.font.body, "Times New Roman"),
  size: size,
  hyphenate: S.hyphenate,
  top-edge: 0.8em,
  bottom-edge: -0.2em,
  costs: (orphan: 0%, widow: 100%),
)
#set par(spacing: 0pt, leading: 0pt)
#set block(spacing: 0pt)

// The font fallback chain of a block (D6a): Arabic and Hebrew blocks lead with the faces the trial
// found clean; every other block leads with the body family and falls back glyph by glyph.
#let chain(b) = {
  let body = S.font.body
  if b.lang == "ar" {
    ("Geeza Pro", "Times New Roman", body)
  } else if b.lang == "he" {
    ("Arial Hebrew", "Times New Roman", body)
  } else {
    (body, "Times New Roman", "Geeza Pro", "Arial Hebrew")
  }
}

// A footnote entry at the page foot, like today's exporter: a short rule, then "N. " and the text at
// 10 pt on a 12 pt pitch, 4 pt between entries. A note longer than the room left continues on the
// next page (Typst's own behaviour).
#set footnote.entry(separator: align(left, line(length: 100pt, stroke: 0.5pt)), clearance: 6pt, gap: 4pt, indent: 0pt)
#show footnote.entry: it => {
  set text(size: 10pt, top-edge: 0.8em, bottom-edge: -0.2em)
  set par(leading: 2pt, spacing: 2pt, first-line-indent: 0pt, justify: false)
  [#numbering(it.note.numbering, 1). ]
  it.note.body
}

// One run: text with its marks. `b` is the block the run sits in (its font chain).
#let run-content(r, b) = {
  if "note" in r {
    // A footnote: the first reference to a note. The number is the model's (already per section
    // where that setting asks), shown as given in the text and in the entry. The entry's text is
    // set here, so it carries the block's language and font chain; its paragraphs after the first
    // start 12 pt in, as in today's exporter.
    let n = doc.notes.at(r.note - 1)
    let body = n.paragraphs.enumerate().map(((i, p)) => {
      let words = p.map(rr => run-content(rr, b)).join()
      if i == 0 { words } else { parbreak() + h(12pt) + words }
    }).join()
    footnote(numbering: _ => [#n.number], {
      set text(lang: b.lang, dir: if b.dir == "rtl" { rtl } else { ltr }, font: chain(b))
      body
    })
  } else if r.at("tab", default: false) {
    h(36pt)
  } else if r.at("br", default: false) {
    linebreak()
  } else {
    let c = [#r.at("text", default: "")]
    if r.at("bold", default: false) { c = text(weight: "bold", c) }
    if r.at("italic", default: false) { c = text(style: "italic", c) }
    if r.at("underline", default: false) { c = underline(c) }
    if r.at("strike", default: false) { c = strike(c) }
    if "highlight" in r { c = highlight(fill: rgb(r.highlight), c) }
    if "color" in r { c = text(fill: rgb(r.color), c) }
    if "font" in r { c = text(font: (r.font, ..chain(b)), c) }
    // The raised and lowered marks go inside the size, so a run with its own size is shrunk too.
    if r.at("sup", default: false) {
      c = text(size: 0.7em, baseline: -0.33em, top-edge: 0.6em, bottom-edge: -0.2em, c)
    }
    if r.at("sub", default: false) {
      c = text(size: 0.7em, baseline: 0.2em, top-edge: 0.6em, bottom-edge: 0em, c)
    }
    // A line is as tall as its biggest letters ask and never shorter than a body line. What a tall line has beyond
    // the body's leading (`para` adds that) stands half above its letters and half below, as on the page.
    if "size" in r {
      let tall = calc.max(r.size * 1pt, size)
      let extra = calc.max(0pt, (b.at("lineSpacing", default: 1) - 1) * (tall - size)) / 2
      c = text(size: r.size * 1pt, top-edge: 0.8 * tall + extra, bottom-edge: -0.2 * tall - extra, c)
    }
    c
  }
}

// The runs of a block as one piece of content.
#let runs(rs, b) = rs.map(r => run-content(r, b)).join()

// A heading draws only its words; the block around it (made by `para`) holds the spacing, the
// indents and the "stays with the next block" rule. Typst's own heading size and weight are taken
// off: both come from the runs, as the data gives them.
// APA (AP-21): level 3 and deeper are italic; level 1 is centred in `para`.
#show heading: it => {
  set text(size: size, weight: "regular")
  if apa and it.level >= 3 { text(style: "italic", it.body) } else { it.body }
}

// One text block: a paragraph, a heading or a code block, with indents, first-line indent,
// alignment, language, direction and spacing. Space before and after are added as fixed gaps, as
// today's exporter adds them as blank height. The outer block carries the indents as its inset (a
// `pad` would hide the block from the page flow, and `sticky` only works on a flow child).
#let para(b, in-cell: false) = {
  let lead = calc.max(0pt, (b.lineSpacing - 1) * size)
  let a = b.at("align", default: none)
  if apa and a == none and b.kind == "heading" and b.at("level", default: 1) == 1 { a = "center" }
  let aligned = if a == "center" { center } else if a == "right" { right } else if a == "left" { left } else { start }
  let marker = b.at("marker", default: none)
  // A heading, or a block marked "keep with next", never ends a page. (Not in a table cell: there such a block never
  // splits, and one taller than the page would run off it.)
  let keep = not in-cell and (b.kind == "heading" or b.at("keepNext", default: false))
  if b.spaceBefore > 0 { v(b.spaceBefore * 1pt) }
  if b.kind == "paragraph" and b.runs.len() == 0 and marker == none {
    // An empty paragraph keeps one line.
    block(width: 100%, height: size, [])
  } else {
    // A paragraph with a footnote reference is laid out straight in the page flow, with no block
    // around it. Typst keeps a note on the page of its reference by moving the reference's line to
    // the next page when the entry does not fit, but it cannot do that for a line inside a block that
    // may break (the entry is then left for the next page, found in TY-9). The left indent is made
    // with a hanging indent instead of the block's inset. A paragraph with a right indent, a
    // right-to-left one and one kept with the next block still go in a block.
    let has-note = b.kind == "paragraph" and b.runs.any(r => "note" in r)
    let direct = has-note and not keep and b.indentRight == 0 and b.dir == "ltr"
    let lines = {
      set text(lang: b.lang, dir: if b.dir == "rtl" { rtl } else { ltr }, font: chain(b))
      set par(leading: lead)
      // Widow and orphan control on for text blocks: no page starts or ends with a single line of
      // a paragraph. (A 0% orphan cost turns orphan control OFF in Typst 0.15.) A paragraph that
      // holds a footnote reference has orphan control off and widow control on: with orphan control
      // on, Typst moves the paragraph's first line to the next page but leaves the note on the page
      // before (found in the trial, measured again in TY-9, in a block and in the page flow alike).
      set text(costs: (orphan: if has-note { 0% } else { 100% }, widow: 100%))
      if b.kind == "code" {
        // Code: the raw text, tabs as four spaces, blank lines and indents kept, in the mono face
        // at body size (raw's own smaller size and font are reset on purpose).
        show raw: set text(font: (S.font.mono, "Courier New"), size: size)
        // (A tab size given as an argument of raw() is ignored by Typst 0.15; the set rule works.)
        set raw(tab-size: 4)
        align(aligned, raw(b.text, block: true))
      } else {
        // The explicit par() matters: text laid out in a block with only a set rule does not
        // take the first-line indent (measured in TY-6).
        let left = if direct { b.indentLeft * 1pt } else { 0pt }
        align(aligned, par(
          leading: lead,
          justify: a == "justify",
          hanging-indent: left,
          first-line-indent: (amount: left + b.firstLine * 1pt, all: true),
          {
            if marker != none { [#marker] }
            if b.kind == "heading" {
              // A heading with no words is not listed in the contents (as `tocEntries`).
              let blank = b.runs.all(r => r.at("text", default: "").trim() == "")
              // The supplement carries the plain words to the contents.
              heading(level: b.at("level", default: 1), outlined: b.at("outlined", default: true) and not blank, supplement: b.at("plain", default: ""), runs(b.runs, b))
            } else {
              runs(b.runs, b)
            }
          },
        ))
      }
    }
    if direct {
      lines
    } else {
      block(
        width: 100%,
        sticky: keep,
        inset: (left: b.indentLeft * 1pt, right: b.indentRight * 1pt),
        lines,
      )
    }
  }
  // The last line of a block also takes its leading, so every line is one pitch tall.
  if lead > 0pt { v(lead) }
  if b.spaceAfter > 0 { v(b.spaceAfter * 1pt) }
}

// A picture: its fitted size comes from the data (stretch, never crop). The 6 pt above and below
// sit inside the block, so the block is 12 pt taller than the picture, as in today's exporter. A
// picture marked "keep with next" never ends a page, so its caption stays with it.
#let picture(b) = block(
  width: 100%,
  sticky: b.keepNext,
  inset: (y: 6pt),
  align(center, image(
    "/img/" + str(b.index),
    format: b.format,
    width: b.width * 1pt,
    height: b.height * 1pt,
    fit: "stretch",
  )),
)

// A table. Column widths in the data are shares of the text width (as in today's exporter), so
// they become fractions; without them every column is the same. The leading `headerRows` rows
// repeat at the top of each page the table runs onto, and header cells are bold. A body row may
// split across a page (Typst's default), so a row taller than a page runs on and loses no words.
// Each cell is laid out by `render`, the same function that lays out body blocks, so a table
// inside a cell works.
#let draw-table(t, render) = {
  let cols = if "colWidths" in t { t.colWidths.map(w => w * 1fr) } else { (1fr,) * t.columns }
  let cell(c) = table.cell(
    colspan: c.colspan,
    rowspan: c.rowspan,
    {
      set text(weight: "bold") if c.header
      render(c.blocks)
    },
  )
  let head = t.rows.slice(0, t.headerRows).flatten().map(cell)
  let rest = t.rows.slice(t.headerRows).flatten().map(cell)
  v(6pt)
  table(
    columns: cols,
    stroke: 0.5pt,
    inset: 4pt,
    ..(if head.len() > 0 { (table.header(..head),) } else { () }),
    ..rest,
  )
  v(6pt)
}

// The contents page (as `src/export/pdf/toc.ts`): "Contents" centred and bold, 24 pt of space, then one
// single-spaced entry per outlined heading of level 1 and 2 (`outline` lists nothing else): level 2 is
// 36 pt in, a long title hangs 36 pt, dot leaders run to the page number at the right margin, 6 pt
// after each entry. The number is the one the heading's page shows in its own label (roman in the front
// matter, the body from 1, a title page not counted), not the page's place in the file. A page that
// shows no number (the title page) gets an entry with no dots and no number.
#let toc-number(p) = {
  let front = front-pages()
  if front == 0 and title-first and p == 1 { "" } else { page-number(p, front).n }
}
#show outline.entry: it => context {
  let number = toc-number(it.element.location().page())
  block(
    width: 100%,
    below: 6pt,
    inset: (left: if it.level == 2 { 36pt } else { 0pt }),
    par(hanging-indent: 36pt, first-line-indent: 0pt, justify: false, {
      it.element.supplement
      if number != "" {
        [ ]
        box(width: 1fr, repeat[.])
        [ ]
        number
      }
    }),
  )
}
#let contents-page() = {
  align(center, text(weight: "bold")[Contents])
  v(2 * size)
  outline(title: none, depth: 2)
  pagebreak(weak: true)
}

// Dispatches on the block kind. Cards TY-9 to TY-11 add the notes, the bibliography, the page
// numbers and the contents page.
#let blocks(bs, in-cell: false) = {
  for b in bs {
    if b.kind == "paragraph" or b.kind == "heading" or b.kind == "code" {
      para(b, in-cell: in-cell)
    } else if b.kind == "pageBreak" {
      pagebreak()
    } else if b.kind == "bodyStart" {
      // The body starts on a new page; the marker tells the page labels where.
      pagebreak(weak: true)
      [#metadata(none) <body-start>]
    } else if b.kind == "contents" {
      contents-page()
    } else if b.kind == "image" {
      picture(b)
    } else if b.kind == "table" {
      draw-table(b, blocks.with(in-cell: true))
    }
  }
}

#blocks(doc.blocks)

// The bibliography: on a new page, its title in bold, then each entry with a 36 pt hanging indent
// and 10 pt after it. An entry flagged `heading` is bold (a sub-heading of the list). Nothing is
// drawn when the data holds none.
#if doc.bibliography != none {
  pagebreak(weak: true)
  let b = (lang: "en", dir: "ltr")
  // APA: the title is centred, and the entries sit at body line spacing with no space after.
  let lead = if apa { calc.max(0pt, (S.lineSpacing - 1) * size) } else { 0pt }
  // A heading, so that a contents block lists it.
  let title = doc.bibliography.title
  block(width: 100%, sticky: true, below: lead, align(if apa { center } else { start }, heading(level: 1, outlined: true, supplement: title, text(weight: "bold", title))))
  for e in doc.bibliography.entries {
    block(width: 100%, par(
      hanging-indent: 36pt,
      justify: false,
      leading: lead,
      first-line-indent: 0pt,
      {
        set text(font: chain(b))
        if e.heading { text(weight: "bold", runs(e.runs, b)) } else { runs(e.runs, b) }
      },
    ))
    if apa { v(lead) } else { v(10pt) }
  }
}
