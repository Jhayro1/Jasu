import { BarChart3, Bot, Circle, Database, DatabaseBackup, GitBranch, Palette, PanelRight, Play, Plus, Search, ShieldAlert } from 'lucide-react';
import type { OperationsView } from './OperationsModal';
import { useWorkspaceStore } from '../stores/workspace.store';

interface TitlebarProps {
  isRunning: boolean;
  onRun: () => void;
  onConnect: () => void;
  onConnectionCenter: () => void;
  onOpenDiagram: () => void;
  onOpenAi: () => void;
  onOpenThemes: () => void;
  onOpenOperations: (view: OperationsView) => void;
}

export function Titlebar({ isRunning, onRun, onConnect, onConnectionCenter, onOpenDiagram, onOpenAi, onOpenThemes, onOpenOperations }: TitlebarProps) {
  const activeConnection = useWorkspaceStore(state => state.activeConnection);
  const connections = useWorkspaceStore(state => state.connections);
  const setCommandPaletteOpen = useWorkspaceStore(state => state.setCommandPaletteOpen);
  const setRightPanel = useWorkspaceStore(state => state.setRightPanel);

  return (
    <header className="titlebar">
      <div className="titlebar__brand">
        <Database size={16} />
        <span>Jasu</span>
      </div>
      <button className="connection-pill" type="button" onClick={onConnectionCenter}>
        <Circle size={9} className={activeConnection ? 'status-dot status-dot--ok' : 'status-dot'} />
        {activeConnection?.name ?? `${connections.length} connections`}
      </button>
      <div className="titlebar__spacer" />
      <button className="secondary-action" type="button" onClick={onConnect}>
        <Plus size={14} />
        Nueva conexión
      </button>
      <button className="secondary-action" type="button" disabled={!activeConnection} onClick={onOpenDiagram}>
        <GitBranch size={14} />
        Diagrama BD
      </button>
      <button className="secondary-action" type="button" disabled={!activeConnection} onClick={onOpenAi}>
        <Bot size={14} />
        IA
      </button>
      <button className="secondary-action" type="button" disabled={!activeConnection} onClick={() => onOpenOperations('metrics')}>
        <BarChart3 size={14} />
        Metrics
      </button>
      <button className="secondary-action" type="button" disabled={!activeConnection} onClick={() => onOpenOperations('backups')}>
        <DatabaseBackup size={14} />
        Backups
      </button>
      <button className="secondary-action" type="button" disabled={!activeConnection} onClick={() => onOpenOperations('safe-change')}>
        <ShieldAlert size={14} />
        Safe Change
      </button>
      <button className="secondary-action" type="button" onClick={onOpenThemes}>
        <Palette size={14} />
        Temas
      </button>
      <button className="primary-action primary-action--compact" type="button" disabled={isRunning || !activeConnection} onClick={onRun}>
        <Play size={14} />
        {isRunning ? 'Running' : 'Run'}
      </button>
      <button className="icon-button" type="button" title="Command palette" onClick={() => setCommandPaletteOpen(true)}>
        <Search size={15} />
        <kbd>Ctrl K</kbd>
      </button>
      <button className="icon-button icon-button--square" type="button" title="Inspector" onClick={() => setRightPanel('inspector')}>
        <PanelRight size={15} />
      </button>
    </header>
  );
}
