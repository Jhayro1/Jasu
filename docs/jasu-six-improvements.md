# Jasu: seis mejoras principales

## Resumen

Este documento describe las seis mejoras implementadas para convertir Jasu en una herramienta de trabajo diario para PostgreSQL: inserción rápida desde resultados, hojas SQL múltiples, árbol lateral con menú contextual, cambios grandes con flujo seguro, backups/importación y dashboard de métricas con análisis de slow queries.

## 1. Inserción rápida desde resultados

- El grid de resultados muestra un botón `Add` cuando hay una conexión activa y una tabla regular seleccionada.
- `Add` crea una fila editable al inicio del grid.
- Cada celda permite elegir `value`, `NULL` o `DEFAULT`.
- `Insert` abre un modal con el SQL que se ejecutará y botón para copiar.
- La ejecución requiere aprobación explícita y el backend vuelve a generar el SQL antes de ejecutar.
- El backend valida tabla y columnas contra metadata real y ejecuta valores como parámetros.

Endpoints:

- `POST /api/insert/preview`
- `POST /api/insert`

## 2. Hojas SQL múltiples y acciones de resultados

- El editor soporta varias hojas SQL con estado independiente.
- El botón `+` crea una nueva hoja.
- Cada hoja conserva SQL, límite, resultado, error y query en ejecución.
- El selector de límite tiene `10`, `50`, `100`, `500`, `1000` y `Unlimited`.
- El valor por defecto es `10`.
- El backend aplica el límite como wrapper únicamente para consultas `SELECT`/`WITH` de una sola sentencia.
- Los resultados se pueden exportar como CSV, JSON, NDJSON o SQL `INSERT`.
- Se puede cancelar una query activa mediante el endpoint existente.

Endpoint existente:

- `POST /api/query`
- `POST /api/query/cancel/:id`

## 3. Sidebar colapsable y menú contextual

- El árbol lateral permite colapsar conexión y schemas.
- Anticlick sobre conexión, schema o tabla abre un menú contextual.
- Acciones disponibles:
  - Conexión: refresh, métricas, backups, copiar nombre.
  - Schema: refresh, nueva query, copiar nombre.
  - Tabla: select rows limit 10/100, inspect, copiar nombre calificado, enviar al editor, search, alter, refresh.
- Las acciones peligrosas no se ejecutan desde el menú; abren centros de operación o modales.

## 4. Safe Change Center para cambios grandes

- El usuario pega DDL en el panel `Safe Change`.
- Jasu clasifica riesgo: `low`, `medium`, `high`, `blocked`.
- Cambios bloqueados: `DROP DATABASE`, `DROP SCHEMA`, `TRUNCATE`.
- Cambios recomendados:
  - `CREATE INDEX CONCURRENTLY` para índices en producción.
  - `ADD CONSTRAINT ... NOT VALID` y luego `VALIDATE CONSTRAINT`.
  - Backfill por lotes cuando el cambio pueda reescribir tablas.
- Antes de ejecutar, Jasu intenta generar backup con `pg_dump`.
- Si el backup falla, el DDL no se ejecuta.

Endpoints:

- `POST /api/safe-change/analyze`
- `POST /api/safe-change/execute`

## 5. Backups, importación y restauración

- `Backup Center` permite crear backups con `pg_dump`.
- Los dumps se guardan en `/data/backups`.
- Se registran jobs con estado `running`, `success` o `failed`.
- Se puede registrar un archivo existente para restauración futura.
- Restore usa `psql --file` y requiere aprobación explícita.

Endpoints:

- `POST /api/backups`
- `GET /api/backups`
- `POST /api/backups/import`
- `POST /api/backups/:id/restore`
- `GET /api/jobs/:id`

Requisito de runtime:

- La imagen Docker debe incluir `pg_dump`, `psql` y `pg_restore`.

## 6. Métricas y slow query analyzer

Dashboard de métricas:

- Tamaño de base.
- Conexiones activas/idle.
- Queries esperando.
- Queries largas.
- Cache hit ratio.
- Commits, rollbacks y deadlocks.
- Tablas grandes.
- Índices no usados.
- Locks.
- Métricas del pool interno cuando están disponibles.

Slow query analyzer:

- Modo seguro por defecto: `EXPLAIN (FORMAT JSON)`.
- Modo avanzado: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`.
- Clasificación: `fast`, `watch`, `slow`, `critical`.
- Detecta scans secuenciales, sorts y costos altos.
- Sugiere revisar índices con plantillas copiables.

Endpoints:

- `GET /api/metrics/:connectionId`
- `POST /api/slow-query/analyze`

## Criterios de aceptación

- `pnpm typecheck` pasa.
- `pnpm lint` pasa.
- `pnpm test` pasa.
- `pnpm build:web` pasa.
- `cargo test` pasa.
- El Docker build debe validarse cuando Docker Desktop/Linux engine esté activo.
- Las operaciones destructivas requieren aprobación explícita.
- Los cambios grandes no se ejecutan si el backup previo falla.
