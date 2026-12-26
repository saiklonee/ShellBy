"use client";

import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { Language } from "@shellby/core/types";
import * as monaco from "monaco-editor/editor/editor.api.js";
import "monaco-editor/features/register.all.js";
import "monaco-editor/languages/definitions/javascript/register.js";
import "monaco-editor/languages/definitions/python/register.js";
import { useEffect, useRef, useState } from "react";
import { MonacoBinding } from "y-monaco";
import * as Y from "yjs";
import type { Person } from "./use-room.ts";

window.MonacoEnvironment = {
  getWorker: () => new Worker(new URL("monaco-editor/editor/editor.worker.js", import.meta.url), { type: "module" }),
};

monaco.editor.defineTheme("shellby", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "", foreground: "F5F3EE", background: "191731" },
    { token: "comment", foreground: "9691B5" },
    { token: "keyword", foreground: "A79FFF" },
    { token: "string", foreground: "6FD3A0" },
    { token: "number", foreground: "FFC58F" },
  ],
  colors: {
    "editor.background": "#191731",
    "editor.foreground": "#F5F3EE",
    "editor.lineHighlightBackground": "#211F3D",
    "editor.lineHighlightBorder": "#211F3D",
    "editor.selectionBackground": "#4B3FD199",
    "editorCursor.foreground": "#F5F3EE",
    "editorLineNumber.foreground": "#8983A8",
    "editorLineNumber.activeForeground": "#F5F3EE",
    "editorIndentGuide.background1": "#34315A",
    "editorOverviewRuler.border": "#191731",
    "editorWidget.background": "#211F3D",
    "editorWidget.border": "#34315A",
  },
});

function createEditor(element: HTMLElement, options: monaco.editor.IStandaloneEditorConstructionOptions) {
  void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
  return monaco.editor.create(element, {
    automaticLayout: true,
    fontSize: 14,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    theme: "shellby",
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--font-jetbrains-mono"),
    lineHeight: 1.6,
    padding: { top: 20, bottom: 12 }, // room for the name above a cursor on the first line
    ...options,
  });
}

/** Shows code that nobody is editing, such as a moment in a replay. */
export function CodeView({ code, language }: { code: string; language: Language }) {
  const element = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor | null>(null);
  useEffect(() => {
    const created = createEditor(element.current!, { readOnly: true, ariaLabel: "Code at this moment" });
    setEditor(created);
    return () => {
      created.getModel()?.dispose();
      created.dispose();
    };
  }, []);
  useEffect(() => {
    const model = editor?.getModel();
    if (!editor || !model) return;
    monaco.editor.setModelLanguage(model, language);
    if (model.getValue() === code) return;
    const scroll = editor.getScrollTop();
    model.setValue(code);
    editor.setScrollTop(scroll);
  }, [editor, code, language]);
  return <div ref={element} className="h-full" data-testid="editor" />;
}

export function Editor(props: { provider: HocuspocusProvider; language: Language; readOnly: boolean; people: Person[] }) {
  const { provider, language, readOnly, people } = props;
  const element = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    const created = createEditor(element.current!, { model: null, ariaLabel: "Shared code editor" });
    setEditor(created);
    return () => created.dispose();
  }, []);

  useEffect(() => editor?.updateOptions({ readOnly }), [editor, readOnly]);

  useEffect(() => {
    if (!editor) return;
    const text = provider.document.getText(`code:${language}`);
    const model = monaco.editor.createModel(text.toString(), language);
    model.setEOL(monaco.editor.EndOfLineSequence.LF); // shared positions count one character per line end
    editor.setModel(model);
    const binding = new MonacoBinding(text, model, new Set([editor]), provider.awareness);
    // Monaco's own undo doesn't know about the other person's edits. This one undoes only yours.
    const history = new Y.UndoManager(text, { trackedOrigins: new Set([binding]) });
    const { CtrlCmd, Shift } = monaco.KeyMod;
    const { KeyZ, KeyY } = monaco.KeyCode;
    const undo = editor.addAction({ id: "shellby.undo", label: "Undo", keybindings: [CtrlCmd | KeyZ], run: () => void history.undo() });
    const redo = editor.addAction({ id: "shellby.redo", label: "Redo", keybindings: [CtrlCmd | KeyY, CtrlCmd | Shift | KeyZ], run: () => void history.redo() });
    return () => {
      undo.dispose();
      redo.dispose();
      history.destroy();
      binding.destroy();
      model.dispose();
    };
  }, [editor, provider, language]);

  return (
    <>
      <style>{people.map(cursorStyle).join("\n")}</style>
      <div ref={element} className="h-full" data-testid="editor" />
    </>
  );
}

function cursorStyle({ id, name, role }: Person) {
  const color = role === "interviewer" ? "#a79fff" : "#6fd3a0";
  // The name comes from another person's browser, so write every character as a CSS escape.
  const safeName = Array.from(name, (character) => `\\${character.codePointAt(0)!.toString(16)} `).join("");
  return `
    .yRemoteSelection-${id} { background: ${color}40; }
    .yRemoteSelectionHead-${id} { position: absolute; border-left: 2px solid ${color}; height: 100%; }
    .yRemoteSelectionHead-${id}::after {
      content: "${safeName}"; position: absolute; left: -2px; top: -1.2em; padding: 0 4px;
      background: ${color}; color: #191731; font: 500 11px/1.3 var(--font-instrument-sans), sans-serif; white-space: nowrap; border-radius: 3px;
    }`;
}
