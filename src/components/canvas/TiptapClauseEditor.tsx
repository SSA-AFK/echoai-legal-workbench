"use client";

import { memo, useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import { buildSelectionAiPrompt, plainTextToRichHtml, sanitizeRichHtml } from "@/lib/documents/rich-text";

export type ClauseDraft = { body: string; richHtml?: string };

interface Props {
  clauseUid: string;
  clauseNumber: string;
  clauseTitle: string;
  initialBody: string;
  initialRichHtml?: string;
  autoFocus: boolean;
  busyAi: boolean;
  onChange: (clauseUid: string, draft: ClauseDraft) => void;
  onFocusEditor: (editor: Editor | null) => void;
  onSelectionAiAction: (prompt: string) => void;
}

const extensions = [
  StarterKit.configure({
    codeBlock: false, blockquote: false, heading: false, horizontalRule: false,
    code: false, strike: false, link: false, underline: false,
  }),
  Underline,
  TextAlign.configure({ types: ["paragraph", "listItem"] }),
  Placeholder.configure({ placeholder: "请输入条款正文…" }),
];

export function MarkButtons({ editor }: { editor: Editor | null }) {
  return (
    <>
      {([
        ["bold", "加粗 (Ctrl+B)", <b key="b">B</b>, "toggleBold"],
        ["italic", "斜体 (Ctrl+I)", <i key="i">I</i>, "toggleItalic"],
        ["underline", "下划线 (Ctrl+U)", <u key="u">U</u>, "toggleUnderline"],
      ] as const).map(([mark, label, icon, command]) => (
        <button key={mark} type="button" title={label} aria-label={label}
          className="clause-format font-serif" disabled={!editor} aria-pressed={editor?.isActive(mark)}
          onMouseDown={event => event.preventDefault()}
          onClick={() => editor?.chain().focus()[command]().run()}>
          {icon}
        </button>
      ))}
    </>
  );
}

// Keep the full text in the document for search and scrolling. Once activated,
// retain each editor so scrolling away never drops its undo history.
export const TiptapClauseEditor = memo(function TiptapClauseEditor(props: Props & { eager: boolean }) {
  const preview = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(props.eager || props.autoFocus);
  const [focusRequested, setFocusRequested] = useState(false);
  useEffect(() => {
    const node = preview.current;
    if (!node || active) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setActive(true);
    }, { root: node.closest(".docx-paper-bg"), rootMargin: "280px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [active]);

  if (active || props.autoFocus || focusRequested) {
    return <ActiveClauseEditor {...props} autoFocus={props.autoFocus || focusRequested} />;
  }
  const html = sanitizeRichHtml(props.initialRichHtml || "") || plainTextToRichHtml(props.initialBody);
  return (
    <div ref={preview} className="tiptap-clause-content cursor-text" tabIndex={0}
      onFocus={() => setFocusRequested(true)} onPointerDown={() => setFocusRequested(true)}
      dangerouslySetInnerHTML={{ __html: html }} />
  );
});

const ActiveClauseEditor = memo(function ActiveClauseEditor({
  initialBody, initialRichHtml, clauseUid, clauseNumber, clauseTitle,
  autoFocus, busyAi, onChange, onFocusEditor, onSelectionAiAction,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [{ content, originalBody }] = useState(() => ({
    content: sanitizeRichHtml(initialRichHtml || "") || plainTextToRichHtml(initialBody),
    originalBody: initialBody,
  }));
  const initialHtml = useRef<string | null>(null);
  const [bubble, setBubble] = useState<{ left: number; top: number; selectedText: string } | null>(null);

  function syncSelection({ editor }: { editor: Editor }) {
    if (!editor.isFocused || !container.current) return;
    const { from, to } = editor.state.selection;
    if (from === to) {
      setBubble(prev => (prev === null ? prev : null));
      return;
    }
    const selectedText = editor.state.doc.textBetween(from, to, "\n", "\n");
    if (!selectedText.trim()) {
      setBubble(prev => (prev === null ? prev : null));
      return;
    }
    const start = editor.view.coordsAtPos(from);
    const end = editor.view.coordsAtPos(to);
    const box = container.current.getBoundingClientRect();
    const scale = box.width / container.current.offsetWidth || 1;
    const left = ((start.left + end.right) / 2 - box.left) / scale;
    const top = (start.top - box.top) / scale;
    setBubble(prev =>
      prev && prev.selectedText === selectedText && Math.abs(prev.left - left) < 0.5 && Math.abs(prev.top - top) < 0.5
        ? prev
        : { selectedText, left, top }
    );
  }

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content,
    parseOptions: { preserveWhitespace: "full" },
    autofocus: autoFocus ? "start" : false,
    editorProps: {
      attributes: { role: "textbox", "aria-multiline": "true", "aria-label": clauseNumber + " " + clauseTitle },
    },
    onCreate: ({ editor }) => { initialHtml.current = editor.getHTML(); },
    onSelectionUpdate: syncSelection,
    onFocus: ({ editor }) => {
      onFocusEditor(editor);
      syncSelection({ editor });
    },
    onBlur: () => {
      setBubble(prev => (prev === null ? prev : null));
      onFocusEditor(null);
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      // Undo can restore the original document with different HTML entity spelling.
      if (html === initialHtml.current) {
        onChange(clauseUid, { body: originalBody, richHtml: content });
        return;
      }
      const { doc } = editor.state;
      onChange(clauseUid, {
        body: doc.textBetween(0, doc.content.size, "\n", "\n"),
        richHtml: sanitizeRichHtml(html),
      });
    },
  });

  function requestAi(mode: "revise" | "check") {
    if (!bubble || busyAi) return;
    const prompt = buildSelectionAiPrompt(mode, { clauseNumber, clauseTitle, clauseUid, selectedText: bubble.selectedText });
    if (prompt) onSelectionAiAction(prompt);
  }

  return (
    <div className="relative" ref={container}>
      {editor ? <EditorContent editor={editor} /> : (
        <div className="tiptap-clause-content" dangerouslySetInnerHTML={{ __html: content }} />
      )}
      {editor && bubble && (
        <div role="toolbar" aria-label="选中文字操作"
          className="absolute z-20 flex items-center gap-0.5 rounded-lg border border-[#dfe3e9] bg-white p-1 shadow-lg font-sans whitespace-nowrap -translate-x-1/2 -translate-y-full"
          style={{ top: bubble.top - 6, left: `clamp(115px, ${bubble.left}px, 100% - 115px)` }}
          onMouseDown={event => event.preventDefault()}>
          <MarkButtons editor={editor} />
          <span className="mx-1 h-4 w-px bg-[#dfe3e9]" />
          <button type="button" className="clause-format" disabled={busyAi} onClick={() => requestAi("revise")}>AI 改写</button>
          <button type="button" className="clause-format" disabled={busyAi} onClick={() => requestAi("check")}>查红线</button>
        </div>
      )}
    </div>
  );
});
