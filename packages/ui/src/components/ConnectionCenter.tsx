import { ArrowRight, Circle, Database, LockKeyhole, Plus, Server, Zap } from 'lucide-react';
import type { ConnectionResult } from '@jasu/contracts';

interface ConnectionCenterProps {
  connections: ConnectionResult[];
  onEnter: (connection: ConnectionResult) => void;
  onNewConnection: () => void;
}

export function ConnectionCenter({ connections, onEnter, onNewConnection }: ConnectionCenterProps) {
  return (
    <section className="connection-center">
      <div className="connection-center__header">
        <div>
          <p className="eyebrow">PostgreSQL client</p>
          <h1>Conexiones</h1>
          <p>Agrega tus bases de datos y abre una conexión para consultar schemas, tablas y resultados.</p>
        </div>
        <button className="primary-action" type="button" onClick={onNewConnection}>
          <Plus size={15} />
          Nueva conexión
        </button>
      </div>

      {connections.length > 0 ? (
        <div className="connection-grid">
          {connections.map(connection => (
            <button
              className="connection-card"
              key={connection.connectionId}
              type="button"
              onClick={() => onEnter(connection)}
            >
              <div className="connection-card__top">
                <span className="connection-card__icon">
                  <Database size={18} />
                </span>
                <span className="connection-card__status">
                  <Circle size={8} className="status-dot status-dot--ok" />
                  {connection.status}
                </span>
              </div>
              <strong>{connection.name}</strong>
              <span>{connection.postgresVersion ?? 'PostgreSQL'}</span>
              <div className="connection-card__meta">
                <span>
                  <Zap size={13} /> {connection.latencyMs}ms
                </span>
                <span>
                  <LockKeyhole size={13} /> segura
                </span>
                <ArrowRight size={15} />
              </div>
            </button>
          ))}
        </div>
      ) : (
        <button className="empty-connections" type="button" onClick={onNewConnection}>
          <span className="connection-card__icon">
            <Server size={18} />
          </span>
          <strong>No hay conexiones</strong>
          <span>Agrega una conexión PostgreSQL para empezar.</span>
        </button>
      )}
    </section>
  );
}
