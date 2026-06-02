import Editor, { type OnMount } from '@monaco-editor/react';
import { useCallback } from 'react';
import { useWorkspaceStore } from '../stores/workspace.store';
import { createMonacoTheme, monacoThemeName } from '../styles/monaco-theme';
import { themeChangedEvent } from '../theme';

interface SqlEditorProps {
  onRun: () => void;
}

export default function SqlEditor({ onRun }: SqlEditorProps) {
  const sql = useWorkspaceStore(state => state.activeSql);
  const setSql = useWorkspaceStore(state => state.setActiveSql);

  const handleMount: OnMount = useCallback(
    (editor, monaco) => {
      const syncTheme = () => {
        monaco.editor.defineTheme(monacoThemeName, createMonacoTheme());
        monaco.editor.setTheme(monacoThemeName);
      };
      syncTheme();
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, onRun);
      window.addEventListener(themeChangedEvent, syncTheme);
      editor.onDidDispose(() => window.removeEventListener(themeChangedEvent, syncTheme));
    },
    [onRun],
  );

  return (
    <Editor
      height="100%"
      defaultLanguage="sql"
      value={sql}
      theme={monacoThemeName}
      onMount={handleMount}
      onChange={value => setSql(value ?? '')}
      options={{
        fontFamily: 'Geist Mono, Consolas, monospace',
        fontSize: 13,
        lineHeight: 20,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        padding: { top: 12, bottom: 12 },
      }}
    />
  );
}
