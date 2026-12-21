# Arquitectura de SIG-Churrinhos

Arquitectura del árbol de diciembre de 2026. El manifiesto identifica la aplicación como `sig-churrinhos-pmv` versión `2.0.0`. La sección de verificación vincula las suites vigentes y conserva la línea base del 10 de diciembre. [package.json](package.json)

## Estructura y ejecución

La aplicación es un monolito modular en TypeScript y ESM. En desarrollo, Vite sirve la SPA y envía `/api` a Express en el puerto local 3001. Tras compilar el frontend, `npm start` ejecuta Express con `tsx` y sirve la API y `dist` desde el mismo origen en el puerto 8443 por defecto. PostgreSQL y SMTP son servicios separados. `npm run dev:services` inicia PostgreSQL 17 y Mailpit con Docker Compose o Podman y espera la disponibilidad de PostgreSQL. `GET /api/health` comprueba conectividad con la base. [package.json](package.json) · [vite.config.ts](vite.config.ts) · [Entrada del servidor](src/server/index.ts) · [compose.yaml](compose.yaml) · [Arranque de servicios](scripts/dev-services.mjs)

```mermaid
flowchart LR
    Browser["Navegador · React"] -->|"/api · JSON, CSV y sesión"| Api["Monolito Express"]
    Api --> Security["Seguridad y auditoría"]
    Api --> Stock["Stock y Producción"]
    Api --> Accounting["Contabilidad"]
    Api --> Dashboard["Indicadores de gestión"]
    Accounting --> StockRepo["Repositorio de stock"]
    Stock --> StockRepo
    Security --> Pg[("PostgreSQL · Prisma")]
    StockRepo --> Pg
    Stock --> Pg
    Accounting --> Pg
    Dashboard --> Pg
    Security --> Mail["SMTP"]
```

| Capa o área | Responsabilidad y ubicación |
| --- | --- |
| Presentación | React organiza las pantallas por módulo. `App.tsx` restaura la sesión, filtra navegación por permisos y concentra la recarga de sesión y stock. La navegación por módulos usa estado React. [App.tsx](src/App.tsx) · [Componentes](src/components) · [Catálogo de módulos](src/config/modules.ts) |
| Adaptadores HTTP | `securityApi.ts`, `stockApi.ts` y `accountingApi.ts` definen contratos del cliente y usan `fetch` mediante `lib/api.ts`. Contabilidad usa un hook de consulta con cancelación. [Adaptadores](src/application) · [Cliente HTTP](src/lib/api.ts) · [useAccountingQuery.ts](src/components/contabilidad/useAccountingQuery.ts) |
| Aplicación del servidor | Express monta Seguridad bajo `/api`, Stock y Producción bajo `/api/stock`, Contabilidad bajo `/api/accounting` e indicadores bajo `/api/dashboard`. Las rutas validan con Zod, solicitan autorización, coordinan servicios y serializan respuestas. Parte de la lógica de aplicación vive directamente en los routers. [Entrada del servidor](src/server/index.ts) · [Seguridad](src/server/security/router.ts) · [Stock](src/server/stock/routes.ts) · [Contabilidad](src/server/accounting/routes.ts) · [Indicadores](src/server/dashboard/routes.ts) |
| Dominio | Clases y reglas de permisos, recetas, lotes, movimientos y cálculos contables. El dominio se comparte entre el servidor y partes de la SPA. [src/domain](src/domain) |
| Infraestructura | Prisma con `@prisma/adapter-pg`, repositorio de existencias, auditoría, correo con Nodemailer y adaptadores CSV. El esquema y la migración SQL definen el almacenamiento efectivo. [Prisma](src/server/prisma.ts) · [Stock](src/server/stock/repository.ts) · [Auditoría](src/server/security/audit.ts) · [Correo](src/server/security/mail.ts) · [Migraciones](prisma/migrations) |
| PMV en memoria y datos de trabajo | `services.ts`, `database.ts` y `persistence.ts` sostienen los servicios y pruebas iniciales. La SPA usa HTTP y conserva algunos contratos de `services.ts`. Los datos iniciales reutilizan `createSeedDatabase`. Los comandos de PostgreSQL permiten migrar, cargar datos iniciales, generar actividad histórica y reinicializar un destino explícito de desarrollo o pruebas. [PMV](src/application/services.ts) · [Datos del PMV](src/data/seed.ts) · [Datos iniciales](prisma/initial-data.ts) · [Carga histórica](docs/showcase.md) · [Reinicialización](prisma/reset.ts) |

### Tecnologías

| Área | Dependencias y herramientas |
| --- | --- |
| Frontend | React y React DOM 19, Vite 8 con plugin React, Tailwind CSS 4, CSS de la aplicación y Chart.js. |
| Servidor | Node.js, Express 5, Zod 4, dotenv, Nodemailer y utilidades criptográficas de Node.js. |
| Persistencia y precisión | PostgreSQL 17 en Compose, Prisma 7, `@prisma/adapter-pg`, `pg` y `decimal.js`. |
| Desarrollo y verificación | npm con lockfile, TypeScript 5 en modo estricto, `tsx`, Concurrently, Vitest 5 y Oxfmt. `postinstall` genera el cliente Prisma. |

Versiones declaradas y configuración en [package.json](package.json), [package-lock.json](package-lock.json), [tsconfig.json](tsconfig.json) y [compose.yaml](compose.yaml).

## Recorridos y reglas transversales

### Seguridad

La API implementa alta e invitación, verificación, recuperación y cambio de contraseña, login y logout, bloqueo temporal, sesiones con expiración y revocación, y administración de usuarios, roles, permisos, política y auditoría. Los enlaces de invitación, verificación, recuperación personal y restablecimiento administrativo tienen propósitos independientes y consumo único. Las contraseñas usan scrypt con sal. Los tokens se guardan por hash. La sesión viaja en una cookie HttpOnly y SameSite con Secure según la URL configurada. El servidor recompone los permisos efectivos a partir de roles activos, roles hijos y permisos directos. Las revocaciones de cuenta identifican una asignación por su clave compuesta. [Autenticación](src/server/security/auth.ts) · [Correo](src/server/security/mail.ts) · [Credenciales](src/server/security/credentials.ts) · [Roles y usuarios](src/server/security/model.ts) · [Administración](src/server/security/admin.ts) · [Rutas](src/server/security/router.ts)

En cada inicio de sesión la marca `claveTemporal` determina si se debe renovar la contraseña. `requireActor` impide el acceso operativo hasta completar el cambio. Los enlaces públicos rotan dentro de la transacción. El envío de recuperación es asíncrono y sus errores quedan en la bitácora.

### Auditoría correlacionada

[El middleware](src/server/security/auditContext.ts) genera un UUID por solicitud mediante AsyncLocalStorage. [transact](src/server/prisma.ts) lo asocia a cada intento en PostgreSQL con configuración local. Los disparadores registran las diferencias de columnas permitidas en `cambio_auditoria`. [writeAudit](src/server/security/audit.ts) guarda el evento de negocio con el mismo UUID. La API registra fallos después de revertir si no existe ya un rechazo o error confirmado. Las consultas de auditoría usan un límite superior de identificador y cargan las diferencias bajo demanda. [Cobertura y límites](docs/segunda-evolucion.md).

### Clientes, búsqueda y políticas

[Clientes](src/server/customers.ts) resuelve alta, consulta, edición, baja lógica y reasignación aprobada. Los campos personales comunes se guardan en la tabla de cliente. La venta conserva una referencia opcional y el nombre de contraparte. [Search](src/components/ui/Search.tsx) consulta `GET /api/search` por entidad con Prisma, SQL parametrizado y `unaccent`. Recupera veinte resultados por página y descarta respuestas tardías. El formulario pide el catálogo contable compacto. Las vistas que ya reciben una colección también pueden filtrarla en memoria.

[Variables](src/components/Variables.tsx) y [API](src/server/policy.ts) usan el mismo [esquema tipado](src/domain/policy.ts). La revisión del documento controla las escrituras concurrentes y cada diferencia origina un evento. El servidor vuelve a comprobar la autorización para cada acción.

### Stock y Producción

El catálogo diferencia materias primas y productos terminados. `postStock` registra un movimiento con origen, autor, cantidad y saldos antes y después, y actualiza la existencia dentro de la transacción del llamador. Las cantidades de movimiento admiten hasta tres decimales según la unidad. La carga inicial y las anulaciones tienen validaciones de unicidad y las correcciones conservan sus vínculos. Las planillas mensuales de Churrinhos y materias primas se calculan en el cliente a partir de los movimientos de artículos en kg. [Rutas de Stock](src/server/stock/routes.ts) · [Repositorio](src/server/stock/repository.ts) · [Planilla](src/application/stockApi.ts) · [Migración inicial](prisma/migrations/20261129000100_initial/migration.sql)

Cada lote conserva la versión de receta usada. La validación calcula insumos y confirma o rechaza. El inicio vuelve a comprobar disponibilidad. La vía directa crea, valida e inicia dentro de una transacción salvo aprobación previa. El cierre separa una pérdida opcional del consumo útil o del resultado de producto. Registra lo apto y admite cero. Las rectificaciones guardan la revisión anterior y aplican diferencias. Las existencias se modifican al cerrar. El ajuste y la anulación conservan los movimientos originales. Una cuenta con `PRD_LOTES_VER` consulta el lote y sus consumos sin depender del acceso al catálogo general ni al historial de stock. [Dominio de Stock](src/domain/stock.ts) · [Servicios de Producción](src/server/stock/production.ts) · [Consulta autorizada](src/server/stock/routes.ts)

### Contabilidad

`OperacionContable` representa compras, ventas, ingresos y egresos. Compras y ventas confirman el efecto inventariable con el repositorio de stock. El libro de caja reconoce cobros y pagos efectivos, incluidos parciales. El envío cobrado forma parte del total comercial y su costo interno genera un egreso separado. El descuento se aplica sobre productos con un límite según permisos. La anulación genera compensaciones y, para una venta, permite indicar si hubo devolución de producto. [Operaciones](src/server/accounting/operations.ts) · [Dominio contable](src/domain/accounting.ts) · [Esquema Prisma](prisma/schema.prisma)

La referencia de venta procede de `precioVenta` y la de compra de `costoReferencia`. Los adicionales se incluyen en el total acordado. El precio unitario derivado se guarda redondeado, mientras el subtotal exacto alimenta caja y panel. [Corrección de venta](src/components/contabilidad/SaleCorrection.tsx) envía revisión, motivo y renglones a `POST /api/accounting/operations/:id/correct`. La operación, los movimientos por la diferencia, la revisión y el evento se confirman juntos. Las decisiones contables están en [D08](DECISIONS.md#d08--gestión-comercial-y-trazabilidad).

Los balances mensuales guardan totales y referencias a movimientos de origen por versión. Si se incorporan movimientos del mismo mes, la última versión figura como desactualizada. El balance general agrega las últimas versiones generadas de los meses del intervalo y el patrimonio inicial. El panel general y las pestañas de indicadores consultan sus agregados en el servidor, según los permisos y sin tomar una página de las grillas como fuente. Los rangos se interpretan con el calendario operativo de Rosario y la fecha civil cuando corresponde. [Reportes](src/server/accounting/reports.ts) · [Consulta de indicadores](src/server/dashboard/routes.ts) · [Calendario](src/domain/operatingCalendar.ts) · [Dashboard](src/components/Dashboard.tsx)

[DashboardProvider](src/components/dashboard/DashboardFilters.tsx) vive en el espacio de trabajo de la cuenta. La [regla compartida](src/domain/dashboard.ts) determina filtros disponibles por área y permisos. [El servidor](src/server/dashboard/routes.ts) valida cada parámetro y calcula indicadores con una lectura consistente de PostgreSQL. Se conserva el criterio de caja al filtrar saldo anterior y movimientos del período.

### Exportación de reportes

Los informes locales declaran su tipo y formato en `POST /api/reports/prepare`. La API valida el permiso del informe antes de registrar la preparación. Los CSV de caja y auditoría se registran en sus propios endpoints.

El frontend prepara una vista de impresión con los datos autorizados de cada panel o grilla. Incluye los filtros aplicados, la fecha de emisión en hora de Rosario, los gráficos y los totales de la vista cuando corresponden. Auditoría y sesiones recorren las páginas de sus consultas HTTP. El navegador genera el PDF desde el diálogo de impresión. [Componente de exportación](src/components/ui/PdfReport.tsx) · [Paginación de Seguridad](src/components/seguridad/loadReportPages.ts)

### Límites y patrones

- El detalle de Composite, State, fábrica de movimientos, Strategy, Repository y Unit of Work identifica sus participantes en el flujo activo. `transact` usa aislamiento serializable y reintenta conflictos informados por Prisma o por el adaptador PostgreSQL. Las mutaciones de stock y contabilidad registran su evento de éxito en la misma transacción. [Patrones](docs/architecture.md#patrones-comprobados-en-el-flujo-activo) · [Prisma](src/server/prisma.ts)
- **Persistencia y contratos.** PostgreSQL conserva claves, restricciones, referencias y decimales de precisión explícita. La migración añade un trigger que protege la bitácora de cambios y borrados. La fecha contable es civil y el día operativo se calcula en la zona de Rosario. En varios DTO se convierten `Decimal` y `BigInt` a `number`. [Esquema](prisma/schema.prisma) · [Migración inicial](prisma/migrations/20261129000100_initial/migration.sql) · [Fechas y errores HTTP](src/server/http.ts) · [DTO de Stock](src/server/stock/routes.ts) · [DTO contables](src/server/accounting/operations.ts)

## Estado funcional

El código contiene recorridos de ambas entregas de G02. La primera comprende Seguridad, Stock y Producción. La segunda incorpora Contabilidad integrada con Stock. El panel y la vista de Arquitectura complementan esos módulos. La tabla separa las capacidades encontradas de los pendientes observados por inspección. [G02 del PDF local, p. 9](src/imports/SIG_Churrinhos.pdf#page=9)

| Módulo | Evidencia en el árbol | Pendiente o alcance parcial |
| --- | --- | --- |
| Seguridad | Sesión persistente, correo por propósito, administración, política, consulta de sesiones y CSV de auditoría. Edición e inactivación con diálogo y filtro de estado. [Servidor](src/server/security) · [Pantallas](src/components/seguridad) | Acordar recuperación operativa ante fallos de correo posteriores a otros cambios de cuenta y requisitos de grilla y exportación. |
| Stock | Catálogo, mínimos, carga inicial, movimientos, historial, ajustes, anulaciones y planillas en kg. [Servidor](src/server/stock) · [Pantallas](src/components/stock) | CU-STK-03/04 prevén conversión a unidad base. CU-STK-10 incluye filtro por usuario, detalle de origen/compensaciones y metadatos de exportación. El historial actual ofrece filtros por texto, tipo y fecha, origen en cada fila y CSV de filas filtradas. |
| Producción | Recetas versionadas, consulta con permiso directo, edición de borradores, validación, inicio, mermas, cierre, ajustes y anulación. [Servidor](src/server/stock/production.ts) · [Pantallas](src/components/produccion) | Se admiten kg y unidades enteras. Sigue pendiente una equivalencia para presentaciones sin rendimiento conocido. |
| Contabilidad | Compras, ventas, caja, cobros y pagos parciales, recurrencias de egreso, descuentos, envío, anulaciones y balances. [Servidor](src/server/accounting) · [Pantallas](src/components/contabilidad) | Los importes sugeridos comparten el redondeo decimal del dominio. La recurrencia muestra vencimientos y requiere confirmación manual. Categorías, unidades y medios de pago se cargan por seed o se definen como enumeraciones, con gestión por interfaz pendiente de definición de alcance. |
| Panel y soporte | Indicadores con gráficos y filtros por período, alertas, historial reciente y la pantalla Más información. [Dashboard](src/components/Dashboard.tsx) · [Más información](src/components/ArchitectureView.tsx) | Los indicadores de existencias describen el saldo actual. Los artefactos pendientes del diploma se especifican en la guía de defensa. [Revisión académica](docs/defensa.md#revisión-de-criterios-académicos) |

### Deuda y riesgos inferidos

- Las consultas de stock cargan historiales completos y algunas colecciones que luego descartan por permisos. Operaciones y movimientos contables también se consultan sin paginar. El volumen puede elevar latencia, memoria y tamaño de respuesta. El cumplimiento del objetivo de menos de dos segundos requiere medición en el ambiente objetivo. [Rutas de Stock](src/server/stock/routes.ts) · [Rutas contables](src/server/accounting/routes.ts) · [Reportes](src/server/accounting/reports.ts) · [RNF del PDF, p. 19](src/imports/SIG_Churrinhos.pdf#page=19)
- Los routers contienen reglas, consultas y mapeos. Los adaptadores importan algunos tipos del PMV y el seed todavía construye su base en memoria. Simplificar esos límites de forma incremental reduciría el costo de mantener dos recorridos. [Adaptadores](src/application) · [Rutas de Stock](src/server/stock/routes.ts) · [Seed](prisma/seed.ts)
- La serialización de escrituras protege invariantes de base. Los reenvíos HTTP, los fallos parciales de correo y las fechas retroactivas necesitan criterios operativos propios para que el usuario pueda recuperar o conciliar una operación. [Transacciones](src/server/prisma.ts) · [Autenticación](src/server/security/auth.ts) · [Operaciones](src/server/accounting/operations.ts) · [Repositorio](src/server/stock/repository.ts)

El backlog detalla evidencia, alcance y criterios de cierre. El registro de arquitectura recoge las decisiones vigentes y las que requieren ratificación. [TODO.md](TODO.md) · [DECISIONS.md](DECISIONS.md)

## Evidencia de verificación

La [candidata del 20 de diciembre](docs/aceptacion.md) actualiza los resultados de las revisiones anteriores.

Las regresiones actuales se documentan en la guía de pruebas junto con sus bases y servicios requeridos. La guía de defensa distingue las conclusiones por inspección y los criterios que todavía deben verificarse. [Pruebas](testing.md) · [Defensa](docs/defensa.md)

### Línea base del 10 de diciembre de 2026

| Evidencia | Resultado y límite |
| --- | --- |
| `npm run typecheck` | Pasó con Node.js 22.23.1 y npm 10.9.8. |
| `npm test` | Pasaron 23 pruebas en dos suites. Veinte cubren servicios del PMV en memoria, incluida navegación y permisos. Tres cubren reglas del dominio contable. [Servicios](src/application/services.test.ts) · [Contabilidad](src/domain/accounting.test.ts) |
| `npm run build -- --outDir /tmp/sig-churrinhos-architecture-build-20261210` | Vite compiló el cliente en un directorio temporal. |
| `./node_modules/.bin/prisma validate` | El esquema fue validado. La comprobación no aplica migraciones ni ejecuta consultas de negocio. |
| Comprobaciones acotadas con datos sintéticos | Se reprodujeron la pantalla de lotes sin pestañas con permiso de lectura, un desfase de un centavo en el formulario, una donación anulada que sigue en la columna de regalos y el redondeo previo al techo de un insumo indivisible. [T02–T05](TODO.md#línea-base-y-defectos-reproducidos) |
| Aceptación HTTP y navegador | El antecedente de esa línea base está en el registro de verificación histórica. [Verificación histórica](docs/verification.md) |

El Trabajo de Diploma v1.1 tiene 76 páginas. G02 está en la p. 9, N05 empieza en la p. 72 y el plan mínimo está en la p. 74. El anexo reúne los diagramas de dominio, clases, secuencias, comportamiento, casos de uso y persistencia. Para trazar requisitos, usá el identificador del caso de uso y la edición del PDF. [PDF local](src/imports/SIG_Churrinhos.pdf) · [Anexo de diagramas](src/imports/SIG_Churrinhos_Diagramas.pdf) · [Verificación histórica](docs/verification.md)
