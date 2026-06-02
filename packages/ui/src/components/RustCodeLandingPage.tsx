import {
  ArrowRight,
  Boxes,
  Cable,
  CheckCircle2,
  CircuitBoard,
  Database,
  FileJson2,
  GitPullRequest,
  KeyRound,
  Layers3,
  Lock,
  Network,
  Route,
  ShieldCheck,
  Terminal,
  TestTube2,
} from 'lucide-react';

interface RustCodeLandingPageProps {
  onStart: () => void;
}

const rustModules = [
  {
    path: 'apps/api/src/main.rs',
    title: 'HTTP runtime',
    detail: 'Arranca Tokio, configura tracing JSON, carga env vars, arma AppState, define rutas Axum, aplica auth y sirve el frontend estatico.',
  },
  {
    path: 'apps/api/src/settings.rs',
    title: 'Persistencia cifrada',
    detail: 'Guarda conexiones y proveedores IA en /data/jasu-config.json, cifra secretos con AES-256-GCM y expone solo metadata enmascarada.',
  },
  {
    path: 'apps/api/src/sql_guard.rs',
    title: 'Guard rails SQL',
    detail: 'Parsea SQL con sqlparser y bloquea tokens peligrosos en flujos de IA o mejoras automatizadas.',
  },
  {
    path: 'apps/api/src/ai.rs',
    title: 'AI boundary',
    detail: 'Aisla proveedores IA, prompts, respuestas y errores para no mezclar negocio de API con clientes externos.',
  },
  {
    path: 'crates/pgvault-core/src/pool.rs',
    title: 'PoolRegistry',
    detail: 'Administra pools sqlx por connectionId, tracking de queries activas, cancelacion con pg_cancel_backend y runtime config.',
  },
  {
    path: 'crates/pgvault-core/src/query.rs',
    title: 'Query engine',
    detail: 'Ejecuta SQL, aplica limit seguro para SELECT/WITH, codifica tipos PostgreSQL a CellValue y mide tiempos.',
  },
  {
    path: 'crates/pgvault-core/src/schema.rs',
    title: 'Schema introspection',
    detail: 'Consulta pg_catalog e information_schema para schemas, tablas, columnas, indices y foreign keys.',
  },
  {
    path: 'crates/pgvault-core/src/ssh.rs',
    title: 'SSH tunnel',
    detail: 'Usa russh, verifica fingerprint, autentica password/private key y crea forwarding local 127.0.0.1:0.',
  },
  {
    path: 'crates/pgvault-api-contract/src/lib.rs',
    title: 'Contratos Rust',
    detail: 'Define structs serializables con serde y OpenAPI schema para mantener la frontera de API estable.',
  },
  {
    path: 'apps/desktop/src-tauri/src/lib.rs',
    title: 'Desktop adapter',
    detail: 'Expone comandos Tauri delgados que reutilizan PoolRegistry sin duplicar logica de base de datos.',
  },
];

const requestFlow = [
  {
    title: '1. Entra request',
    detail: 'Axum recibe /api/query, /api/backups, /api/metrics, etc. Las rutas protegidas pasan por middleware auth.',
  },
  {
    title: '2. AppState comparte dependencias',
    detail: 'Los handlers reciben State<AppState>: pools, config store, token, data_dir y jobs concurrentes.',
  },
  {
    title: '3. Handler valida contrato',
    detail: 'El body JSON se deserializa a structs de pgvault-api-contract. Si no coincide, Axum corta antes del negocio.',
  },
  {
    title: '4. Core ejecuta trabajo',
    detail: 'PoolRegistry abre pool, aplica SSH si existe, ejecuta sqlx, introspecciona metadata o cancela queries.',
  },
  {
    title: '5. Respuesta tipada',
    detail: 'El resultado vuelve como QueryResult, DatabaseMetrics, JasuJob o MaskedConnectionConfig, listo para la UI.',
  },
];

const practices = [
  {
    icon: Layers3,
    title: 'Separacion por capas',
    detail: 'HTTP, settings, core DB, contratos y desktop adapter estan separados. Eso reduce acoplamiento y facilita tests.',
  },
  {
    icon: ShieldCheck,
    title: 'Contratos explicitos',
    detail: 'No se pasan mapas sueltos: se usan structs serializables, enums y tipos compartidos para prevenir drift.',
  },
  {
    icon: Lock,
    title: 'Secretos cifrados',
    detail: 'Passwords, connection strings, SSH private keys y API keys se cifran antes de persistir.',
  },
  {
    icon: Cable,
    title: 'Recursos con ownership',
    detail: 'El SSH tunnel vive dentro de ConnectionEntry. Cuando se elimina la conexion, Drop aborta el forwarding.',
  },
  {
    icon: Network,
    title: 'Concurrencia controlada',
    detail: 'Arc<RwLock<_>> se usa para jobs, settings y pools; tokio::spawn mueve backups al background.',
  },
  {
    icon: TestTube2,
    title: 'Tests de riesgo',
    detail: 'Hay tests para compatibilidad de settings, cifrado SSH, validacion SQL y fingerprint SSH.',
  },
];

const lessons = [
  'Un handler Axum debe ser delgado: parsea, llama servicios, transforma errores y responde.',
  'El estado global debe ser pequeño y explicito; AppState no mezcla UI ni logica de dominio.',
  'Cifrar no es ocultar: la UI recibe metadata enmascarada, nunca secretos descifrados.',
  'Para operaciones largas usa jobs y background tasks; no bloquees el request del browser.',
  'El core reutilizable permite que Web API y Tauri compartan la misma logica de PostgreSQL.',
  'Cada limite de seguridad vive cerca del riesgo: auth en middleware, SQL guard en IA, SSH fingerprint en ssh.rs.',
];

export function RustCodeLandingPage({ onStart }: RustCodeLandingPageProps) {
  return (
    <main className="rust-landing">
      <section className="rust-hero">
        <div className="rust-hero__copy">
          <p className="landing-kicker">
            <CircuitBoard size={14} />
            Rust backend walkthrough
          </p>
          <h1>Como esta construido el backend Rust de Jasu.</h1>
          <p>
            Esta guia explica la implementacion real: rutas Axum, estado compartido, pools sqlx, SSH,
            cifrado, jobs, contratos y las buenas practicas usadas para mantener el codigo mantenible.
          </p>
          <div className="landing-actions">
            <button className="primary-action" type="button" onClick={onStart}>
              Abrir app
              <ArrowRight size={15} />
            </button>
            <a className="secondary-action" href="#rust-practices">
              Ver buenas practicas
            </a>
          </div>
        </div>
        <div className="rust-stack-card">
          <div className="rust-stack-card__cap">
            <Terminal size={17} />
            <span>request lifecycle</span>
          </div>
          <div className="rust-pipeline">
            <span>Axum Router</span>
            <span>Auth middleware</span>
            <span>Typed handler</span>
            <span>PoolRegistry</span>
            <span>PostgreSQL</span>
          </div>
          <pre>{`#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let state = AppState { pools, config, token, jobs };
    let protected = Router::new()
        .route("/query", post(execute_query))
        .route_layer(middleware::from_fn_with_state(state.clone(), auth));
    axum::serve(listener, app).await?;
    Ok(())
}`}</pre>
        </div>
      </section>

      <section className="landing-section">
        <header>
          <p className="landing-kicker">01 / mapa de archivos</p>
          <h2>Que responsabilidad tiene cada modulo Rust</h2>
        </header>
        <div className="rust-module-grid">
          {rustModules.map(module => (
            <article className="rust-module-card" key={module.path}>
              <FileJson2 size={16} />
              <code>{module.path}</code>
              <strong>{module.title}</strong>
              <p>{module.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section rust-flow-section">
        <header>
          <p className="landing-kicker">02 / request flow</p>
          <h2>Como funciona una accion de punta a punta</h2>
        </header>
        <div className="rust-request-flow">
          {requestFlow.map(item => (
            <article key={item.title}>
              <Route size={16} />
              <strong>{item.title}</strong>
              <p>{item.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section" id="rust-practices">
        <header>
          <p className="landing-kicker">03 / buenas practicas</p>
          <h2>Patrones aplicados en el codigo</h2>
        </header>
        <div className="rust-practice-grid">
          {practices.map(practice => {
            const Icon = practice.icon;
            return (
              <article className="rust-practice-card" key={practice.title}>
                <Icon size={17} />
                <strong>{practice.title}</strong>
                <p>{practice.detail}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="landing-section rust-deep-dive">
        <div>
          <p className="landing-kicker">04 / componentes criticos</p>
          <h2>Las piezas que conviene estudiar primero</h2>
        </div>
        <div className="rust-deep-dive__grid">
          <article>
            <Database size={18} />
            <strong>PoolRegistry</strong>
            <p>
              Es el centro operativo. Guarda pools por ID, mantiene queries activas y permite que cada handler
              trabaje con conexiones ya abiertas sin exponer detalles de sqlx a toda la app.
            </p>
          </article>
          <article>
            <KeyRound size={18} />
            <strong>ConfigStore</strong>
            <p>
              Es la frontera de persistencia. Cifra secretos, genera key local cuando no hay secret productivo
              y conserva compatibilidad con el archivo anterior de PgVault.
            </p>
          </article>
          <article>
            <GitPullRequest size={18} />
            <strong>Jobs</strong>
            <p>
              Los backups y safe changes usan JasuJob. El request encola, tokio::spawn ejecuta, y la UI consulta
              estado/progreso sin mantener una peticion larga abierta.
            </p>
          </article>
          <article>
            <Boxes size={18} />
            <strong>Contracts crate</strong>
            <p>
              El crate de contratos evita duplicar modelos. Si cambia BackupCreateRequest, Rust y TypeScript
              tienen un punto claro para sincronizar el comportamiento.
            </p>
          </article>
        </div>
      </section>

      <section className="landing-section rust-lessons">
        <header>
          <p className="landing-kicker">05 / aprendizaje</p>
          <h2>Reglas practicas para escribir Rust asi</h2>
        </header>
        <div className="rust-lesson-list">
          {lessons.map(item => (
            <div key={item}>
              <CheckCircle2 size={15} />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
