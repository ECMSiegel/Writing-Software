# Writing Software

**Free, open-source writing software for writers.** Organize a book, build a paper around your sources, and take your draft all the way to Word or PDF — on your own Mac.

I wanted writing software built for writing. Docs excels in collaborative environments, but stopped meeting my needs for long term projects. The other prominent options had a prominent cost barrier. I built Writing Software to make a focused writing workspace freely available. Writing Software is easy to personalize; change the interface to help with your goals, not mine. No subscription or account: the source is here to inspect, change, and share under the GPL.

Built with AI, not for AI.

[Download for Mac](https://github.com/ECMSiegel/Writing-Software/releases/latest) · [Quick start](#quick-start) · [User guide](docs/user-guide.md) · [Contribute](CONTRIBUTING.md)

![Two sections of one paper open side by side, with the sidebar on the left](docs/evidence/readme/split-light.png)

## What it does

### Write long pieces in sections
![The sidebar with coloured headers and the draft open on a page](docs/evidence/readme/writing-light.png)
- **Sections, not one long file.** The manuscript is a list of sections in the sidebar; open one, drag to reorder.
- **Headers.** Manuscript, Fragments and Research come built in, and you can add your own beside Manuscript (say, "Part two"). The Contents page and every export follow the sidebar order.
- **Fragments.** **Move to Fragments** sets a passage aside instead of deleting it.
- **Scroll through sections.** See every section one after another in one scroll (on in new Blank and imported projects; switch it in Document setup > Writing view, the View menu or the command palette); each section is still edited on its own, and it steps aside while two or more writing panes are open.
- **Up to three panes.** Open two or three sections side by side, a fragment next to the section it came from, or a source's PDF beside the draft. Each pane keeps its own footer and scroll. Undo follows the order of your edits across the open panes.
- **Room to write.** On a narrow window the sidebar tucks away and the Research panel narrows so the page stays readable; on a wide one the bars sit in one column over the page. Lists in the sidebar and the Projects page are one Tab stop, moved with the arrow keys.
- **Pages when you want them.** Page view lays a section out as pages, with rulers, paper size, margins and footnotes. Page breaks in the editor and in exports come from different layout engines, so they can differ.
- **Comments beside the text.** Comment on selected words and show or hide the cards with one switch.
- **A Contents page** lists your headings with their page numbers, and exports can include one.

### Research beside the writing
![A source open in the research panel beside the draft](docs/evidence/readme/research-light.png)
- **Sources in the same window.** Paste a DOI, ISBN, PubMed link or web address and the details are looked up, or enter them by hand, or import from Zotero (CSL JSON or BibTeX).
- **Chicago footnotes or APA 7.** "Cite here" adds a numbered footnote in Chicago 18 form; later citations of the same source shorten themselves, and the bibliography builds itself. Switch a project to APA 7 and each citation moves into its sentence, with a References list; a snapshot is taken first.
- **Quotes keep their pages.** "Capture quote" saves a passage with its page number and inserts the quotation and the citation together.
- **Note peek.** Rest the pointer on a footnote number in a wide window and the note shows in the margin.
- **PDFs.** Upload a PDF, or attach one to a source, and read it beside the draft: search it, highlight words, capture a quote with its page, and check that your quotations match.

### Make it yours
![Settings, a popover with six tabs, open on Appearance](docs/evidence/readme/customise-light.png)
- **Settings in one popover**, with six tabs: General, Appearance, Writing, Shortcuts, Goals and Storage.
- **Look.** System, Light or Dark (Cmd+Shift+L switches), a Plain or Color palette, and any installed font, or a `.ttf` or `.otf` you add, for the whole interface. Looks can be saved and shared as files.
- **The page.** **Document setup** holds the typeface, size, line spacing, paper, margins, headers and page numbers for the whole manuscript.
- **Habits.** Word, daily and deadline goals; an on-device prose check with a switch for each rule; focus mode; rebindable shortcuts and a command palette (Cmd+Shift+P).
- **Templates.** Blank, Chicago, APA 7 student paper and Screenplay set the starting layout.

![Page view in dark mode](docs/evidence/readme/writing-dark.png)

### Safe with the work
- **Saves as you type**, with crash recovery.
- **Snapshots and history.** Take a snapshot before a big revision, compare it side by side, and restore one section or a single paragraph. A past version opens as pages in the main area.
- **Recently deleted.** Deleting shows **Undo** instead of a confirm dialog. Deleted projects wait in "Recently deleted" and go to the Mac's Trash after 30 days by default (changeable, or "Never").
- **Local only.** No account, no subscription, no cloud. It reaches the internet only when you ask: a citation lookup, or **Check for updates**. The optional Zotero refresh talks only to Zotero on your Mac.
- **Easy to get out.** Word (with real footnotes), PDF (Classic, or the Typst engine in the Mac app), Markdown and plain text, plus **Complete project**, one file that carries versions, pictures and PDFs. **Restore from a backup** builds a new project from a dated backup folder.

### All your projects on one page
![The Projects page listing three projects](docs/evidence/readme/projects-light.png)

One outline list with folders, sortable columns, search, and up to three pinned projects or folders.

## Quick start

**You need a Mac running macOS 15 or later.**

**Download it.** Get the `.dmg` from the [latest release](https://github.com/ECMSiegel/Writing-Software/releases/latest), open it, and drag **Writing Software** into Applications. It is built for Apple silicon (M-series) Macs with macOS 15 or later and does not run on an Intel Mac; [0.5.0](https://github.com/ECMSiegel/Writing-Software/releases/tag/v0.5.0) is the last release for Intel. The app isn't signed by Apple yet, so macOS blocks it the first time: try to open it, then go to **System Settings > Privacy & Security** and choose **Open Anyway**.

**Or build it from source:**

1. **Install the tools.** Install [Node.js 22](https://nodejs.org) and [Rust](https://rustup.rs). Then open **Terminal** and install Apple's command line tools if you don't have them:

   ```sh
   xcode-select --install
   ```

2. **Download and run it.** In Terminal, one line at a time:

   ```sh
   git clone https://github.com/ECMSiegel/Writing-Software.git
   cd Writing-Software
   npm ci
   npm run tauri dev
   ```

   The first launch takes a few minutes while it builds. When the window opens, choose **Start new project**, then **Chicago**, and start writing.

3. **Make a real app (optional).** Stop the command above with **Control+C**, then:

   ```sh
   npm run tauri build
   open src-tauri/target/release/bundle/macos
   ```

   Drag **Writing Software.app** into Applications. If macOS warns you the first time, allow it under **System Settings > Privacy & Security**.

The [user guide](docs/user-guide.md) walks through a whole paper: projects, sections, sources, citations, snapshots and export.

## Good to know

- **It's beta.** I use it for real writing, but keep your own backups: **Export > Complete project (.pwproject)** saves a whole project as one file. Known gaps are in [Limitations](docs/limitations.md).
- **A Mac app.** A version that runs in a web browser can be built from the source; it is not published yet. It needs no account; signing in with Google, if you choose to, also keeps your projects in your own Google Drive (see [the guide](docs/user-guide.md#the-browser-version)). There is no Windows or Linux app, and iPad and phones are not supported.
- **Where your writing lives:** each project is a folder in the Mac's app-data area (under `com.folio.writing`). **Settings > Storage > Show path** shows the exact folder. To back up by hand, quit the app and copy the folder.
- **Coming from Personal Word?** It is the same app under a new name. Your projects and settings come with it; keep only one of the two apps in Applications.
- **What it isn't:** a full replacement for Microsoft Word. There are no tracked changes or live collaboration.

## For developers

Tauri 2, React, TypeScript, the Tiptap editor, and Rust with SQLite. Running the tests, the architecture and how saving works are in [Developing Writing Software](docs/development.md). See also [Contributing](CONTRIBUTING.md), the [changelog](docs/changelog.md) and the [validation record](docs/validation.md).

## License

Free and open source under **GPL-3.0-only**: study the code, adapt it, and share it under that license. Bug reports, feedback on how you write, documentation and code all help; start with [Contributing](CONTRIBUTING.md). See [LICENSE](LICENSE) and the [third-party notices](THIRD_PARTY.md).
