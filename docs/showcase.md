# Showcase técnico de SIG-Churrinhos

Esta guía reúne las clases, los patrones y las rutas que podés abrir durante una defensa de 5 a 10 minutos. Usá los enlaces de cada recorrido para pasar de la pantalla al código del servidor y a la persistencia. La [guía de defensa](defensa.md) conserva el checklist académico.

## Diagramas del PDF

Las páginas son las físicas del [Trabajo de Diploma v1.1](../src/imports/SIG_Churrinhos.pdf) y del [anexo de diagramas](../src/imports/SIG_Churrinhos_Diagramas.pdf). El anexo reúne 18 diagramas después de la portada.

| Grupo | Diagramas | Diploma v1.1 | Anexo |
| --- | --- | --- | --- |
| Dominio conceptual | Seguridad, Contabilidad y Stock | 21–23 | 2–4 |
| Diseño de clases | Seguridad, Contabilidad y Stock | 24–26 | 5–7 |
| Dominio del CORE | Producción por lote | 27 | 8 |
| Secuencias | Iniciar sesión y gestionar producción por lote | 28–29 | 9–10 |
| Comportamiento del CORE | Actividad y transición de estados | 32–33 | 11–12 |
| Casos de uso | Seguridad, Stock y Producción, y Contabilidad | 40, 48 y 61 | 13–15 |
| Persistencia | DER general, Contabilidad, Seguridad y Stock y Producción | Referenciados en 74 y 76 | 16–19 |

El diploma también incluye el prototipado general en la p. 20 y los prototipos de planificación, validación, ejecución y cierre del lote en las pp. 36–37. El [diagrama de arquitectura del repositorio](../ARCHITECTURE.md#estructura-y-ejecución) muestra la relación entre React, Express, Prisma y PostgreSQL.

En el flujo actual, validar y arrancar un lote comprueban disponibilidad. El cierre registra el consumo real, la merma de insumos y el ingreso de producto apto. Los lotes finalizados o ajustados se pueden anular mediante compensaciones, como muestra el diagrama de estados actualizado. [Ciclo del lote](../src/server/stock/production.ts#L71) · [Estados](../src/domain/stock.ts#L330)

## Clases principales

| Área | Clases y responsabilidades | Archivos |
| --- | --- | --- |
| Seguridad | `User` reúne los permisos directos y los roles asignados. `SecurityNode` define la consulta que comparten `Permission` y `RoleComposite`. `PrismaSecurityService` coordina el inicio de sesión y verifica el acceso en la API. | [Dominio de Seguridad](../src/domain/security.ts#L28) · [Servicio de Seguridad](../src/server/security/auth.ts#L77) |
| Producción | `RecipeVersion` conserva el rendimiento y las líneas `RecipeDetail`. `calculateFor` escala esas líneas según la cantidad objetivo. `ProductionBatch` representa el lote y delega la validación de transiciones en `ProductionState`. | [Recetas](../src/domain/stock.ts#L275) · [Lote](../src/domain/stock.ts#L396) |
| Stock | `StockMovement` representa un movimiento con tipo, dirección, cantidad y origen. `StockMovementFactory` construye los movimientos de compra, venta, producción, merma, ajuste y anulación. | [Movimiento](../src/domain/stock.ts#L148) · [Fábrica](../src/domain/stock.ts#L203) |
| Contabilidad | `EconomicLine` calcula el subtotal de una línea. `CommercialTotal` combina las líneas, el descuento y el envío cobrado. `EconomicBalance` acumula ingresos y egresos y calcula el resultado. | [Línea y descuentos](../src/domain/accounting.ts#L7) · [Total comercial](../src/domain/accounting.ts#L34) · [Balance](../src/domain/accounting.ts#L56) |

Para explicar cómo se guardan los datos, abrí los modelos Prisma de [Seguridad](../prisma/schema.prisma#L64), [Stock](../prisma/schema.prisma#L227), [Recetas y Producción](../prisma/schema.prisma#L313) y [Contabilidad](../prisma/schema.prisma#L403). Los modelos muestran las relaciones que respaldan el código, como la versión de receta asociada a cada lote y el vínculo entre una operación comercial y sus movimientos.

## Patrones y cómo interactúan

| Patrón | Dónde está | Cómo mostrarlo |
| --- | --- | --- |
| **State** | [`ProductionState.canMoveTo`](../src/domain/stock.ts#L330) y [`ProductionBatch.transitionTo`](../src/domain/stock.ts#L420) | Cada clase de estado declara sus destinos. `validateBatch` reconstruye el lote y lo lleva a `VALIDANDO_STOCK`, desde donde puede quedar confirmado o rechazado. Un rechazado puede volver a borrador para corregirse. |
| **Application Service** | [`preview`, `validateBatch`, `startBatch` y `finishBatch`](../src/server/stock/production.ts#L24) | Estas funciones cumplen el papel de servicio de producción que N05 propone bajo *Facade / Application Service*. El cierre combina el estado del lote, las cantidades reales y las escrituras de stock. La ruta aporta autorización, transacción y auditoría. |
| **Fábrica de movimientos** | [`StockMovementFactory`](../src/domain/stock.ts#L203) y [`makeMovement`](../src/server/stock/repository.ts#L33) | N05 usa la etiqueta *Factory Method*. En este código, una fábrica especializada tiene métodos de creación como `createPurchase` y `createSale`. El repositorio elige cuál llamar y cada método fija la dirección y el origen del movimiento. |
| **Repository** | [`getItem` y `postStock`](../src/server/stock/repository.ts#L10) | Compras, ventas y lotes comparten `postStock`. La función valida cantidad y saldo, actualiza la existencia y guarda el movimiento con el saldo anterior y posterior. Mostrá el rechazo de una salida que dejaría saldo negativo. |
| **Unit of Work / Transacción** | [`transact`](../src/server/prisma.ts#L19), [`change` de Stock](../src/server/stock/routes.ts#L95) y [`writeAudit`](../src/server/security/audit.ts#L16) | `change` comprueba el permiso y llama a `transact`. El cierre, las escrituras de inventario y la auditoría de éxito usan el mismo cliente transaccional. Un fallo de escritura revierte el conjunto. |
| **Strategy** | [`Discount`, `FixedDiscount`, `PercentageDiscount` y `CommercialTotal`](../src/domain/accounting.ts#L17) y [`trade`](../src/server/accounting/operations.ts#L105) | `trade` selecciona la estrategia y `CommercialTotal` invoca `discount.on(subtotal)`. Mostrá cómo el mismo flujo aplica un importe fijo o un porcentaje y comprueba el límite autorizado. |
| **Composite** | [`Permission` y `RoleComposite`](../src/domain/security.ts#L40), [`User.accessTree`](../src/domain/security.ts#L170) y [`loadRoles` / `toDomainUser`](../src/server/security/model.ts#L18) | Este patrón amplía la lista de N05. `Permission` es la hoja y un `RoleComposite` puede contener permisos y otros roles. `accessTree()` reúne los roles y los permisos directos. `collectPermissions()` deduplica por código, por eso un permiso se mantiene mientras otra asignación válida lo siga concediendo. |

## Recorrido de 5 a 10 minutos

1. **Seguridad y acceso efectivo (2 minutos).** Entrá como administrador y abrí **Seguridad → Acceso por usuario**. Mostrá una cuenta de prueba sin roles con el permiso directo `PRD_LOTES_VER`. Esa cuenta puede consultar los lotes. Para explicar el inicio de sesión, seguí `LoginScreen` → `POST /api/auth/login` → `PrismaSecurityService.login`. Después abrí `requireActor` y compará la consulta de `GET /api/stock` con la validación de permisos para finalizar un lote. [Pantalla de login](../src/components/LoginScreen.tsx#L35) · [Ruta de login](../src/server/security/router.ts#L46) · [Permisos en el servidor](../src/server/security/auth.ts#L86) · [Lectura de lotes](../src/server/stock/routes.ts#L17) · [Escritura de lotes](../src/server/stock/routes.ts#L238)
2. **Producción y stock (3 minutos).** En **Producción → Lotes**, abrí un lote histórico finalizado para mostrar su versión de receta, consumos y movimientos. Si vas a ejecutar un cierre, usá un lote de prueba en una base de demostración. La secuencia de escritura es `POST /api/stock/batches` y luego `POST /api/stock/batches/:id/validate`, `/start` y `/finish` sobre el mismo lote. En VS Code seguí `finishBatch` → `ProductionBatch` → `postStock` para explicar State, la fábrica y el límite transaccional. [Pantalla de lotes](../src/components/produccion/ProductionBatches.tsx#L54) · [Alta y transiciones](../src/server/stock/routes.ts#L229) · [Cierre](../src/server/stock/production.ts#L104) · [Escritura de stock](../src/server/stock/repository.ts#L49)
3. **Venta y balance (2 a 3 minutos).** Mostrá una venta a crédito con cobro parcial, descuento o envío. Seguí `POST /api/accounting/operations` → `recordOperation` → `trade` para explicar el total y la salida de stock. Un cobro posterior entra por `POST /api/accounting/operations/:id/payment`. El balance mensual se genera por `POST /api/accounting/balances` y se calcula sobre movimientos económicos del mes. Cerrá en el dashboard con **Últimos tres meses completos** y relacioná ingresos y egresos con los balances del mismo período. [Rutas contables](../src/server/accounting/routes.ts#L67) · [Venta](../src/server/accounting/operations.ts#L105) · [Balance mensual](../src/server/accounting/reports.ts#L83) · [Selector del dashboard](../src/components/Dashboard.tsx#L14)

El montaje de Express muestra los prefijos HTTP de cada módulo. [API](../src/server/index.ts#L42)

## Actividad histórica para la defensa

Usá la base local `sig_churrinhos` o una base cuyo nombre identifique su uso, por ejemplo `sig_churrinhos_demo` o `sig_churrinhos_test`. Para un servidor remoto fijá `NODE_ENV=development` o `NODE_ENV=test`. Aplicá las migraciones y cargá los datos iniciales con el flujo habitual.

```bash
npm run dev:services
npm ci
npm run db:migrate
npm run db:seed:demo
npm run db:seed:showcase
npm run dev
```

En el panel, elegí **Últimos tres meses completos**. Ese filtro coincide con los períodos de la carga por defecto. Para reproducir un conjunto anterior, indicá la fecha de referencia y la semilla y usá el rango personalizado equivalente en el panel.

```bash
npm run db:seed:showcase -- --reference-date=2026-12-14 --seed=churrinhos
```

La fecha por defecto es el día operativo de Córdoba. Todos los días de referencia de un mismo mes y con la misma semilla identifican el mismo conjunto. Los códigos de artículos, lotes y comprobantes empiezan por `HIST-` y contienen el período inicial y la identidad del conjunto. Los artículos también muestran la marca **[Histórico]**. Las auditorías registran la fecha real de carga y la referencia de la operación histórica.

La carga usa compras, ventas, caja, inventario, lotes y balances del servidor en una única transacción. Las fechas comerciales y de caja son civiles. Las fechas efectivas de los lotes y movimientos pertenecen al período generado. Los lotes y los movimientos de stock conservan su fecha real de registro. La validación comprueba volúmenes mensuales, referencias, vínculos, compensaciones, consumos, mermas y saldos históricos, además de conciliar los balances con sus asientos. [Transacción de carga](../prisma/showcase-runner.ts#L11) · [Generación de operaciones](../prisma/showcase-data.ts#L80) · [Validación](../prisma/showcase-integrity.ts#L12)

El comando conserva los datos manuales. Los balances mensuales incluyen toda la caja del período, también la actividad preexistente. Si ya había un balance y hay nuevos movimientos, el servidor genera una nueva versión. Repetir el mismo conjunto verifica los registros y conserva las versiones generadas. Usar otra semilla o un mes de referencia distinto crea otro conjunto y su actividad suma al período que comparta con el anterior. Para una presentación con una sola historia, usá una base dedicada.

Para los casos académicos que requieren períodos vacíos, usá la base inicial sin esta carga o una base aparte. Consultá [testing.md](../testing.md) para elegir la preparación de cada caso.

## Regresiones automatizadas

```bash
npm test -- prisma/showcase-plan.test.ts
SIG_TEST_SHOWCASE_URL='postgresql://USUARIO:CLAVE@127.0.0.1:55432/sig_churrinhos_showcase_test?schema=public' npm test -- prisma/showcase.integration.test.ts
```

Para la integración, prepará la base descartable con `db:migrate` y `db:seed:demo` antes de ejecutar Vitest. La suite usa PostgreSQL para validar la carga, la repetición sin duplicados, el balance general y el rollback frente a una colisión en el catálogo.
