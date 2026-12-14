# Actividad histórica para la defensa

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

La carga usa compras, ventas, caja, inventario, lotes y balances del servidor en una única transacción. Las fechas comerciales y de caja son civiles. Las fechas efectivas de los lotes y movimientos pertenecen al período generado. Los lotes y los movimientos de stock conservan su fecha real de registro. La validación comprueba volúmenes mensuales, referencias, vínculos, compensaciones, consumos, mermas y saldos históricos, además de conciliar los balances con sus asientos.

El comando conserva los datos manuales. Los balances mensuales incluyen toda la caja del período, también la actividad preexistente. Si ya había un balance, el servidor genera una nueva versión. Repetir el mismo conjunto verifica los registros y conserva las versiones generadas. Usar otra semilla o un mes de referencia distinto crea otro conjunto y su actividad suma al período que comparta con el anterior. Para una presentación con una sola historia, usá una base dedicada.

Para los casos académicos que requieren períodos vacíos, usá la base inicial sin esta carga o una base aparte. Consultá [testing.md](../testing.md) para elegir la preparación de cada caso.

## Regresiones automatizadas

```bash
npm test -- prisma/showcase-plan.test.ts
SIG_TEST_SHOWCASE_URL='postgresql://USUARIO:CLAVE@127.0.0.1:55432/sig_churrinhos_showcase_test?schema=public' npm test -- prisma/showcase.integration.test.ts
```

Para la integración, prepará la base descartable con `db:migrate` y `db:seed:demo` antes de ejecutar Vitest. La suite usa PostgreSQL para validar la carga, la repetición sin duplicados, el balance general y el rollback frente a una colisión en el catálogo.
