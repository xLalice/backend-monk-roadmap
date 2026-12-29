import React, { useEffect, useRef } from 'react';
import { EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  bracketMatching,
  HighlightStyle,
  syntaxHighlighting,
} from '@codemirror/language';
import { sql, PostgreSQL } from '@codemirror/lang-sql';
import { javascript } from '@codemirror/lang-javascript';
import { tags } from '@lezer/highlight';

export interface CodeEditorProps {
  value: string;
  onChange?: (next: string) => void;
  language?: 'sql' | 'typescript' | 'go' | 'conf';
  readOnly?: boolean;
  onExecuteShortcut?: () => void;
  ariaLabel?: string;
  minHeight?: string;
}

const gowEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: 'oklch(0.115 0.008 60)',
      color: 'oklch(0.92 0.024 84)',
      fontFamily: "var(--font-mono, 'Fira Code', monospace)",
      fontSize: '12.5px',
      lineHeight: '1.58',
      height: '100%',
      width: '100%',
    },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: "var(--font-mono, 'Fira Code', monospace)",
    },
    '.cm-content': {
      padding: '10px 12px',
      caretColor: 'oklch(0.82 0.14 82)',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'oklch(0.82 0.14 82)',
    },
    '.cm-gutters': {
      backgroundColor: 'oklch(0.13 0.01 64)',
      color: 'oklch(0.50 0.02 70)',
      borderRight: '1px solid oklch(0.28 0.03 68)',
      userSelect: 'none',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'oklch(0.19 0.022 70)',
      color: 'oklch(0.80 0.12 80)',
    },
    '.cm-activeLine': {
      backgroundColor: 'oklch(0.18 0.018 70 / 0.45)',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'oklch(0.42 0.09 76 / 0.42)',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'oklch(0.50 0.11 80 / 0.35)',
      outline: '1px solid oklch(0.80 0.13 82 / 0.65)',
    },
  },
  { dark: true }
);

const gowHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword], color: '#e6b450', fontWeight: '600' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: '#7cc6e8' },
  { tag: [tags.function(tags.variableName), tags.definition(tags.variableName)], color: '#f3d89b' },
  { tag: [tags.string, tags.special(tags.string)], color: '#7ed4a8' },
  { tag: [tags.number, tags.bool, tags.null], color: '#e88b6d' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#7f786c', fontStyle: 'italic' },
  { tag: [tags.propertyName, tags.attributeName], color: '#d8c8a8' },
  { tag: [tags.operator, tags.punctuation], color: '#a89a82' },
]);

function isJsdomEnvironment(): boolean {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
}

function getLangExtension(language: CodeEditorProps['language']): Extension[] {
  if (language === 'sql') return [sql({ dialect: PostgreSQL })];
  if (language === 'typescript') return [javascript({ typescript: true })];
  // Go & Nginx/YAML configs get crisp C-like/JS token coloring without pulling heavy extra parsers
  return [javascript({ typescript: true })];
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  language = 'typescript',
  readOnly = false,
  onExecuteShortcut,
  ariaLabel = 'Code editor',
  minHeight = '260px',
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onExecRef = useRef(onExecuteShortcut);
  onChangeRef.current = onChange;
  onExecRef.current = onExecuteShortcut;

  const useFallbackTextarea = isJsdomEnvironment();

  useEffect(() => {
    if (useFallbackTextarea || !hostRef.current) return;

    const runShortcutKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          onExecRef.current?.();
          return true;
        },
      },
    ]);

    const extensions: Extension[] = [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      drawSelection(),
      bracketMatching(),
      history(),
      gowEditorTheme,
      syntaxHighlighting(gowHighlightStyle),
      ...getLangExtension(language),
      runShortcutKeymap,
      keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
      EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !readOnly) {
          onChangeRef.current?.(update.state.doc.toString());
        }
      }),
    ];

    const state = EditorState.create({
      doc: value,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Rebuild editor when language or readOnly changes
  }, [language, readOnly, ariaLabel, useFallbackTextarea]);

  // Keep external value resets (e.g. Reset Starter Code, switching tabs, Ascension Mutate) in sync
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  if (useFallbackTextarea) {
    return (
      <textarea
        className="gow-code-editor"
        aria-label={ariaLabel}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        style={{ minHeight }}
        onChange={(e) => onChange?.(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            onExecuteShortcut?.();
          }
        }}
      />
    );
  }

  return (
    <div
      ref={hostRef}
      className="gow-cm-host"
      style={{ minHeight, height: '100%', width: '100%', overflow: 'hidden' }}
    />
  );
};
