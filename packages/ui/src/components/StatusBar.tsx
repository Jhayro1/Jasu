import { Clock, Gauge, Rows3 } from 'lucide-react';
import { useWorkspaceStore } from '../stores/workspace.store';

export function StatusBar() {
  const result = useWorkspaceStore(state => state.latestResult);
  const connection = useWorkspaceStore(state => state.activeConnection);

  return (
    <footer className="statusbar">
      <span>
        <Rows3 size={13} /> rows: {result?.rowCount.toLocaleString() ?? '0'}
      </span>
      <span>
        <Clock size={13} /> time: {result ? `${result.elapsedMs}ms` : '-'}
      </span>
      <span>
        <Gauge size={13} /> latency: {connection ? `${connection.latencyMs}ms` : '-'}
      </span>
      <span>{connection?.postgresVersion ?? 'PostgreSQL: disconnected'}</span>
    </footer>
  );
}

