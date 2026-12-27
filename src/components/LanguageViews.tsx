import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { LanguageViewsRequest, LanguageViewsResponse } from "../derived/prose.worker";
import { computeLanguageViews } from "../derived/prose.worker";
import { proseIgnore, proseProjectIgnore } from "../settings/defs/prose";
import { readSetting } from "../settings/store";
import { scrollFadeRef } from "./scrollFade";

/** The strip: each sentence is a button this tall and this wide (in px); the bar is drawn inside it. The width is
 *  one value on purpose: the owner may want it wider (24 px hit areas). */
const STRIP_HEIGHT = 48;
const BAR_WIDTH = 6;

type Block = { start: number; pos: number; length: number };

/** The open section's text: one line per text block, with where each block starts in the text and in the document (`doc`). */
function sectionText(editor: Editor) {
  const lines: string[] = [];
  const blocks: Block[] = [];
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // One character per inline leaf, so offsets in the text are offsets in the document.
    const line = node.textBetween(0, node.content.size, undefined, (leaf) => (leaf.type.name === "hardBreak" ? "\n" : "\uFFFC"));
    blocks.push({ start: at, pos: pos + 1, length: line.length });
    lines.push(line);
    at += line.length + 1;
    return false;
  });
  return { text: lines.join("\n"), blocks, doc: editor.state.doc };
}

/** Three views of the open section: common words, repeated phrases, and a bar for each sentence's length. The
 *  figures come from the prose worker (the same file that finds issues) and are never saved with the project. */
export function LanguageViews({ editor }: { editor: Editor }) {
  const [result, setResult] = useState<LanguageViewsResponse | null>(null);
  const [text, setText] = useState(() => sectionText(editor));
  useEffect(() => {
    // The toolbar has gone to another section with the list open.
    setText((now) => (now.doc === editor.state.doc ? now : sectionText(editor)));
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setText(sectionText(editor)), 250);
    };
    // Any change of the document, including a section switch (setContent does not emit "update").
    const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }) => transaction.docChanged && refresh();
    editor.on("transaction", onTransaction);
    return () => {
      editor.off("transaction", onTransaction);
      if (timer) clearTimeout(timer);
    };
  }, [editor]);
  // One worker for as long as the Views tab is open; only the newest answer is used.
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  useEffect(() => {
    let alive = true;
    const onAnswer = (data: LanguageViewsResponse) => {
      if (alive && data.kind === "views" && data.requestId === latest.current) setResult(data);
    };
    try {
      const made = new Worker(new URL("../derived/prose.worker.ts", import.meta.url), { type: "module" });
      made.addEventListener("message", (event: MessageEvent<LanguageViewsResponse>) => onAnswer(event.data));
      made.addEventListener("error", () => {
        worker.current = null;
        made.terminate();
        setRequest((r) => ({ ...r }));
      });
      worker.current = made;
    } catch {
      worker.current = null;
    }
    return () => {
      alive = false;
      worker.current?.terminate();
      worker.current = null;
    };
  }, []);
  const [request, setRequest] = useState({});
  useEffect(() => {
    const message: LanguageViewsRequest = { kind: "views", requestId: ++latest.current, text: text.text, ignore: [...readSetting(proseIgnore), ...readSetting(proseProjectIgnore)] };
    if (worker.current) worker.current.postMessage(message);
    else setResult(computeLanguageViews(message));
  }, [text, request]);
  const longest = Math.max(1, ...(result?.sentences.map((s) => s.words) ?? []));
  const select = (from: number, to: number) => {
    // Bars of an older text: the new ones are on their way.
    if (text.doc !== editor.state.doc || result?.requestId !== latest.current) return;
    const place = (offset: number) => {
      const block = [...text.blocks].reverse().find((b) => b.start <= offset) ?? text.blocks[0];
      return block ? block.pos + Math.min(offset - block.start, block.length) : 1;
    };
    editor.chain().focus().setTextSelection({ from: place(from), to: place(to) }).scrollIntoView().run();
  };

  const bars = useRef<Array<HTMLButtonElement | null>>([]);
  const [current, setCurrent] = useState(0);
  const count = result?.sentences.length ?? 0;
  const active = Math.min(current, Math.max(0, count - 1));
  const moveBar = (event: KeyboardEvent) => {
    const target = event.key === "ArrowRight" || event.key === "ArrowDown" ? active + 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp" ? active - 1
      : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : null;
    if (target === null || count === 0) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(count - 1, target));
    setCurrent(next);
    bars.current[next]?.focus();
  };

  if (!result) return <section className="language-views stack" aria-label="Language views" ref={scrollFadeRef}><span className="toolbar-field-title">Counting…</span></section>;
  return <section className="language-views stack gap-3" role="region" aria-label="Language views" ref={scrollFadeRef}>
    <div className="stack gap-1">
      <div className="toolbar-field-title">Sentence lengths</div>
      {result.sentences.length === 0 && <span className="toolbar-field-title">No sentences yet.</span>}
      <div className="sentence-strip cluster gap-1" role="group" aria-label="Sentence lengths in words" onKeyDown={moveBar}>
        {result.sentences.map((sentence, index) => <button
          type="button"
          className="sentence-bar"
          key={`${sentence.from}-${index}`}
          ref={(el) => { bars.current[index] = el; }}
          tabIndex={index === active ? 0 : -1}
          style={{ width: `${BAR_WIDTH}px`, height: `${STRIP_HEIGHT}px` }}
          aria-label={`Sentence ${index + 1}, ${sentence.words} ${sentence.words === 1 ? "word" : "words"}`}
          title={`${sentence.words} ${sentence.words === 1 ? "word" : "words"}`}
          onFocus={() => setCurrent(index)}
          onClick={() => select(sentence.from, sentence.to)}
        ><span className="sentence-fill" style={{ height: `${Math.max(8, Math.round((sentence.words / longest) * STRIP_HEIGHT))}px` }} /></button>)}
      </div>
    </div>
    <div className="stack gap-1">
      <div className="toolbar-field-title">Repeated phrases</div>
      {result.phrases.length === 0 && <span className="toolbar-field-title">No phrase is used three times.</span>}
      {result.phrases.map((entry) => <div className="row language-views-row" key={entry.phrase}><span>{entry.phrase}</span><span className="language-views-count">{entry.count}</span></div>)}
    </div>
    <div className="stack gap-1">
      <div className="toolbar-field-title">Common words</div>
      {result.words.length === 0 && <span className="toolbar-field-title">No words yet.</span>}
      {result.words.map((entry) => <div className="row language-views-row" key={entry.word}><span>{entry.word}</span><span className="language-views-count">{entry.count}</span></div>)}
    </div>
  </section>;
}
