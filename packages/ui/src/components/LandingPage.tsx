import {
  ArrowRight,
  Bot,
  Box,
  Braces,
  DatabaseBackup,
  FileCode2,
  Gauge,
  GitBranch,
  Layers3,
  LockKeyhole,
  Palette,
  Radar,
  ServerCog,
  ShieldCheck,
  Sparkles,
  TableProperties,
  TerminalSquare,
} from 'lucide-react';

interface LandingPageProps {
  onStart: () => void;
}

const projectLayers = [
  {
    title: 'apps/web',
    label: 'Vite dev server',
    detail: 'Entrega la SPA y expone un API dev local para trabajar rapido durante desarrollo.',
  },
  {
    title: 'packages/ui',
    label: 'React product shell',
    detail: 'Contiene pantallas, editor SQL, sidebar, modales, dashboard, temas y operaciones.',
  },
  {
    title: 'packages/contracts',
    label: 'Typed API boundary',
    detail: 'Define contratos TypeScript compartidos entre UI, web runtime y clientes.',
  },
  {
    title: 'apps/api',
    label: 'Rust API runtime',
    detail: 'Axum, sqlx, jobs, backups, metricas, slow query analyzer y conexiones guardadas.',
  },
  {
    title: 'crates/pgvault-core',
    label: 'Core database layer',
    detail: 'Pool PostgreSQL, utilidades SQL seguras, SSH tunnel y validaciones de bajo nivel.',
  },
  {
    title: 'Docker',
    label: 'Single self-hosted image',
    detail: 'Sirve frontend estatico y API Rust en un contenedor listo para docker compose.',
  },
];

const technologies = [
  'React 19',
  'TypeScript',
  'Vite',
  'Zustand',
  'HeroUI',
  'Recharts',
  'Rust',
  'Axum',
  'sqlx',
  'russh',
  'Tauri',
  'Docker / GHCR',
  'PostgreSQL tools',
  'pnpm workspaces',
];

const codeFlow = [
  'El browser o Tauri carga la UI y desbloquea el token de API.',
  'La UI llama al cliente tipado en packages/contracts.',
  'El API Rust valida input, resuelve conexiones guardadas y abre pool sqlx.',
  'Si hay SSH, Jasu crea un listener local y reenvia sockets al host PostgreSQL.',
  'Las consultas, metricas, backups y jobs vuelven como contratos JSON estables.',
  'El estado de UI actualiza tabs, resultados, arbol de schema, graficas y modales.',
];

const features = [
  {
    icon: LockKeyhole,
    title: 'Conexiones guardadas',
    detail: 'Las credenciales se persisten cifradas con JASU_SECRET y se reabren desde el centro de conexiones.',
  },
  {
    icon: TerminalSquare,
    title: 'Hojas SQL multiples',
    detail: 'Cada tab conserva SQL, limite, estado de ejecucion, resultado y error propio.',
  },
  {
    icon: TableProperties,
    title: 'Quick insert',
    detail: 'Desde el result grid puedes agregar una fila, previsualizar el INSERT y confirmar.',
  },
  {
    icon: GitBranch,
    title: 'Schema explorer',
    detail: 'El sidebar organiza schemas y tablas, soporta contexto con anticlick y refresco granular.',
  },
  {
    icon: DatabaseBackup,
    title: 'Backups e imports',
    detail: 'Backups por BD, schema o multiples tablas, jobs en background y descarga desde la web.',
  },
  {
    icon: Gauge,
    title: 'Metricas de salud',
    detail: 'Graficas para conexiones, pool, cache hit, locks, transacciones y presion general.',
  },
  {
    icon: Radar,
    title: 'Slow query analyzer',
    detail: 'Usa EXPLAIN JSON para clasificar riesgo, detectar scans y sugerir indices.',
  },
  {
    icon: ShieldCheck,
    title: 'Safe Change Center',
    detail: 'Analiza DDL, exige backup previo y guia cambios grandes con menor riesgo de lock.',
  },
  {
    icon: Bot,
    title: 'Asistente IA',
    detail: 'Genera SQL y planes de mejora usando metadata real de schemas, columnas, FKs e indices.',
  },
  {
    icon: Palette,
    title: 'Temas',
    detail: 'Incluye temas predefinidos y un editor custom para colores de la interfaz.',
  },
];

export function LandingPage({ onStart }: LandingPageProps) {
  return (
    <main className="landing-page">
      <section className="landing-hero">
        <div className="landing-hero__copy">
          <p className="landing-kicker">
            <Sparkles size={14} />
            Jasu architecture tour
          </p>
          <h1>Un cliente PostgreSQL self-hosted con UI, API Rust y Docker en una sola ruta.</h1>
          <p>
            Esta pagina explica como esta organizado el proyecto, que tecnologias usa, como fluye el codigo
            desde la pantalla hasta PostgreSQL y que hace cada modulo funcional.
          </p>
          <div className="landing-actions">
            <button className="primary-action" type="button" onClick={onStart}>
              Abrir app
              <ArrowRight size={15} />
            </button>
            <a className="secondary-action" href="#landing-features">
              Ver funcionalidades
            </a>
          </div>
        </div>
        <div className="landing-system-map" aria-label="Jasu runtime map">
          <div className="system-node system-node--ui">
            <FileCode2 size={18} />
            <strong>React UI</strong>
            <span>tabs, schema, modals</span>
          </div>
          <div className="system-rail" />
          <div className="system-node system-node--api">
            <ServerCog size={18} />
            <strong>Rust API</strong>
            <span>auth, jobs, sqlx</span>
          </div>
          <div className="system-rail" />
          <div className="system-node system-node--db">
            <Braces size={18} />
            <strong>PostgreSQL</strong>
            <span>queries, stats, dump</span>
          </div>
          <div className="system-orbit system-orbit--one">SSH</div>
          <div className="system-orbit system-orbit--two">Docker</div>
          <div className="system-orbit system-orbit--three">GHCR</div>
        </div>
      </section>

      <section className="landing-section">
        <header>
          <p className="landing-kicker">01 / estructura</p>
          <h2>Capas del monorepo</h2>
        </header>
        <div className="landing-layer-grid">
          {projectLayers.map(layer => (
            <article className="landing-layer" key={layer.title}>
              <Box size={16} />
              <span>{layer.label}</span>
              <strong>{layer.title}</strong>
              <p>{layer.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section landing-section--split">
        <div>
          <p className="landing-kicker">02 / stack</p>
          <h2>Tecnologias usadas</h2>
          <p>
            Jasu separa la experiencia visual, los contratos, el runtime de API y el core de base de datos para
            mantener cambios grandes controlados y testeables.
          </p>
        </div>
        <div className="landing-tech-cloud">
          {technologies.map(item => (
            <span key={item}>{item}</span>
          ))}
        </div>
      </section>

      <section className="landing-section">
        <header>
          <p className="landing-kicker">03 / flujo</p>
          <h2>Como viaja una accion por el codigo</h2>
        </header>
        <ol className="landing-flow">
          {codeFlow.map((step, index) => (
            <li key={step}>
              <span>{String(index + 1).padStart(2, '0')}</span>
              <p>{step}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="landing-section" id="landing-features">
        <header>
          <p className="landing-kicker">04 / funcionalidades</p>
          <h2>Que hace cada modulo</h2>
        </header>
        <div className="landing-feature-grid">
          {features.map(feature => {
            const Icon = feature.icon;
            return (
              <article className="landing-feature" key={feature.title}>
                <Icon size={17} />
                <strong>{feature.title}</strong>
                <p>{feature.detail}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="landing-section landing-section--final">
        <Layers3 size={24} />
        <div>
          <h2>Modelo operativo</h2>
          <p>
            En produccion, Docker levanta el binario Rust, sirve el frontend estatico y persiste conexiones,
            backups y jobs dentro de `/data`. La UI no guarda passwords en el browser; solo envia el token
            de sesion y usa el API local/self-hosted.
          </p>
        </div>
        <button className="primary-action" type="button" onClick={onStart}>
          Ir a conexiones
        </button>
      </section>
    </main>
  );
}
