import { Search, X } from 'lucide-react';
import { useWorkspaceStore } from '../stores/workspace.store';

const commands = [
  'New query',
  'Connect to database',
  'Open schema explorer',
  'Export current result as CSV',
  'Show keyboard shortcuts',
  'Create table',
  'Open ER diagram',
];

export function CommandPalette() {
  const open = useWorkspaceStore(state => state.commandPaletteOpen);
  const setOpen = useWorkspaceStore(state => state.setCommandPaletteOpen);

  if (!open) return null;

  return (
    <div className="command-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
      <div className="command-palette" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}>
        <div className="command-input">
          <Search size={16} />
          <input autoFocus placeholder="Run command..." />
          <button type="button" onClick={() => setOpen(false)} aria-label="Close command palette">
            <X size={15} />
          </button>
        </div>
        <div className="command-list">
          {commands.map(command => (
            <button key={command} type="button">
              {command}
              <kbd>Enter</kbd>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

