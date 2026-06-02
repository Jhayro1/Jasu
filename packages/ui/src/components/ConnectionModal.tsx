import { KeyRound, Server, ShieldCheck, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ConnectionConfig, SshAuthMethod } from '@jasu/contracts';

interface ConnectionModalProps {
  open: boolean;
  onClose: () => void;
  onConnect: (config: ConnectionConfig) => Promise<void>;
}

export function ConnectionModal({ open, onClose, onConnect }: ConnectionModalProps) {
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string>();
  const [sshEnabled, setSshEnabled] = useState(false);
  const [sshAuthMethod, setSshAuthMethod] = useState<SshAuthMethod>('password');

  if (!open) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setIsConnecting(true);
    setError(undefined);
    const password = String(form.get('password') || '');
    const sshPassword = String(form.get('sshPassword') || '');
    const privateKey = String(form.get('sshPrivateKey') || '');
    const passphrase = String(form.get('sshPassphrase') || '');
    const hostKeyFingerprint = String(form.get('sshHostKeyFingerprint') || '').trim();
    try {
      const config: ConnectionConfig = {
        name: String(form.get('name') || 'Local Postgres'),
        host: String(form.get('host') || 'localhost'),
        port: Number(form.get('port') || 5432),
        database: String(form.get('database') || 'postgres'),
        user: String(form.get('user') || 'postgres'),
        ...(password ? { password } : {}),
        sslMode: form.get('sslMode') as ConnectionConfig['sslMode'],
      };
      if (sshEnabled) {
        config.ssh = {
          host: String(form.get('sshHost') || ''),
          port: Number(form.get('sshPort') || 22),
          user: String(form.get('sshUser') || ''),
          authMethod: sshAuthMethod,
          ...(sshAuthMethod === 'password' && sshPassword ? { password: sshPassword } : {}),
          ...(sshAuthMethod === 'private_key' && privateKey ? { privateKey } : {}),
          ...(sshAuthMethod === 'private_key' && passphrase ? { passphrase } : {}),
          ...(hostKeyFingerprint ? { hostKeyFingerprint } : {}),
        };
      }
      await onConnect(config);
      onClose();
    } catch (connectError) {
      setError(connectError instanceof Error ? connectError.message : 'Could not connect to database');
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <form className="connection-modal" onSubmit={event => void handleSubmit(event)}>
        <div className="modal-header">
          <div>
            <h2>Nueva conexión</h2>
            <p>El cliente usa el backend Jasu local para conectarse a PostgreSQL.</p>
          </div>
          <button className="icon-button icon-button--square" type="button" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <label>
          Name
          <input name="name" defaultValue="Local Postgres" />
        </label>
        <div className="form-grid">
          <label>
            Host
            <input name="host" defaultValue="localhost" />
          </label>
          <label>
            Port
            <input name="port" defaultValue="5432" inputMode="numeric" />
          </label>
        </div>
        <div className="form-grid">
          <label>
            Database
            <input name="database" defaultValue="postgres" />
          </label>
          <label>
            User
            <input name="user" defaultValue="postgres" />
          </label>
        </div>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" />
        </label>
        <label>
          SSL mode
          <select name="sslMode" defaultValue="prefer">
            <option value="disable">disable</option>
            <option value="prefer">prefer</option>
            <option value="require">require</option>
            <option value="verify-ca">verify-ca</option>
            <option value="verify-full">verify-full</option>
          </select>
        </label>
        <label className="checkbox-line connection-modal__toggle">
          <input
            type="checkbox"
            checked={sshEnabled}
            onChange={event => setSshEnabled(event.target.checked)}
          />
          <span>
            <Server size={14} />
            SSH tunnel
          </span>
        </label>
        {sshEnabled ? (
          <section className="ssh-fields">
            <div className="ssh-fields__header">
              <ShieldCheck size={15} />
              <div>
                <strong>Bastion SSH</strong>
                <span>Jasu abrira un tunel local cifrado hacia el host PostgreSQL.</span>
              </div>
            </div>
            <div className="form-grid">
              <label>
                SSH host
                <input name="sshHost" placeholder="bastion.example.com" />
              </label>
              <label>
                SSH port
                <input name="sshPort" defaultValue="22" inputMode="numeric" />
              </label>
            </div>
            <label>
              SSH user
              <input name="sshUser" placeholder="deploy" />
            </label>
            <label>
              Auth method
              <select
                name="sshAuthMethod"
                value={sshAuthMethod}
                onChange={event => setSshAuthMethod(event.target.value as SshAuthMethod)}
              >
                <option value="password">password</option>
                <option value="private_key">private key</option>
              </select>
            </label>
            {sshAuthMethod === 'password' ? (
              <label>
                SSH password
                <input name="sshPassword" type="password" autoComplete="current-password" />
              </label>
            ) : (
              <>
                <label>
                  Private key
                  <textarea name="sshPrivateKey" spellCheck={false} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" />
                </label>
                <label>
                  Passphrase
                  <input name="sshPassphrase" type="password" autoComplete="current-password" />
                </label>
              </>
            )}
            <label>
              Host key fingerprint
              <input name="sshHostKeyFingerprint" placeholder="SHA256:..." />
            </label>
            <p className="ssh-fields__note">
              <KeyRound size={13} />
              Si lo dejas vacio, Jasu confiara en la primera clave recibida y la guardara cifrada con esta conexion.
            </p>
          </section>
        ) : null}
        {error ? <div className="query-error">{error}</div> : null}
        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary-action" type="submit" disabled={isConnecting}>
            {isConnecting ? 'Conectando' : 'Conectar'}
          </button>
        </div>
      </form>
    </div>
  );
}
