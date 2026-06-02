import type { editor } from 'monaco-editor';

export const monacoThemeName = 'jasu-sql';

export function createMonacoTheme(): editor.IStandaloneThemeData {
  const styles = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  return {
    base: styles.colorScheme === 'light' ? 'vs' : 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword.sql', foreground: stripHash(get('--info', '#a89cff')) },
      { token: 'string.sql', foreground: stripHash(get('--success', '#79e4bb')) },
      { token: 'number.sql', foreground: stripHash(get('--warning', '#ffd166')) },
      { token: 'comment.sql', foreground: stripHash(get('--text-tertiary', '#837394')), fontStyle: 'italic' },
      { token: 'operator.sql', foreground: stripHash(get('--text-primary', '#f7f0ff')) },
    ],
    colors: {
      'editor.background': get('--bg-900', '#100b1c'),
      'editor.foreground': get('--text-primary', '#f7f0ff'),
      'editorLineNumber.foreground': get('--text-tertiary', '#837394'),
      'editorLineNumber.activeForeground': get('--accent', '#ff8b6b'),
      'editorCursor.foreground': get('--accent', '#ff8b6b'),
      'editor.selectionBackground': get('--accent-dim', 'rgba(255, 139, 107, 0.14)'),
      'editor.lineHighlightBackground': get('--bg-850', '#161022'),
    },
  };
}

function stripHash(value: string): string {
  return value.startsWith('#') ? value.slice(1) : value;
}
