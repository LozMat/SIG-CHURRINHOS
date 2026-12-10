# Decisiones de arquitectura

Registro inicial del 10 de diciembre de 2026. **Vigente** describe una decisión observada en el código o en el README. Esta fecha corresponde al registro, porque el historial de adopción no estuvo disponible. **Propuesta** identifica una decisión pendiente de ratificación. Las consecuencias descritas se derivan del comportamiento observado.

## D01 · Monolito modular con API del mismo origen

**Estado.** Vigente.

**Contexto y decisión.** La SPA presenta los módulos de gestión. Express agrupa Seguridad, Stock y Producción, y Contabilidad. En desarrollo Vite reenvía `/api`. En ejecución compilada Express sirve cliente y API juntos.

**Consecuencia.** El cliente puede usar rutas relativas y autenticación con cookie. Las operaciones sobre módulos comparten el proceso de aplicación y la base relacional. La separación entre módulos es lógica y parte de sus contratos vive en los routers. [Arranque](src/server/index.ts) · [Vite](vite.config.ts) · [README](README.md)

## D02 · PostgreSQL como persistencia operativa

**Estado.** Vigente.

**Contexto y decisión.** Prisma y la migración SQL definen el esquema de trabajo. El seed inicializa administrador, roles, permisos, unidades y categorías, con una variante demo que agrega datos operativos. El PMV en memoria se conserva en la base de código y presta datos iniciales y tipos a piezas activas.

**Consecuencia.** Los cambios de esquema requieren considerar la base existente, la migración y el contrato HTTP. La sustitución del PMV requiere trasladar los datos iniciales y contratos que hoy dependen de él, y compensar con cobertura del flujo activo. [Prisma](src/server/prisma.ts) · [Migraciones](prisma/migrations) · [Seed operativo](prisma/seed.ts) · [Servicios y tipos heredados](src/application/services.ts)

## D03 · Autorización efectiva del lado del servidor

**Estado.** Vigente.

**Contexto y decisión.** El servidor valida sesión, vigencia y permisos efectivos. Los permisos se derivan de roles activos, roles hijos y asignaciones directas. La SPA usa esa proyección al mostrar módulos y acciones. Los tokens se persisten por hash y la auditoría tiene protección de solo anexado en PostgreSQL.

**Consecuencia.** Un cambio de permisos afecta el comportamiento de rutas, proyecciones de datos y controles de navegación. Su cobertura requiere probar las tres superficies, incluidos perfiles con permisos individuales. [Servidor de autenticación](src/server/security/auth.ts) · [Modelo de autorización](src/server/security/model.ts) · [Catálogo](src/config/modules.ts) · [Migración inicial](prisma/migrations/20261129000100_initial/migration.sql)

## D04 · Existencias trazables y transacciones compartidas

**Estado.** Vigente.

**Contexto y decisión.** Stock, Producción y Contabilidad usan `postStock` para registrar movimientos de inventario. El saldo se deriva de entradas y salidas y se guarda junto a los movimientos en la transacción. Los cambios de origen y su auditoría exitosa se confirman juntos en los flujos críticos. Las anulaciones generan compensaciones vinculadas.

**Consecuencia.** Una salida inválida revierte la operación incluida en la transacción. Los reintentos de serialización se manejan en `transact`. La semántica de reenvíos de la API es una decisión independiente. [Repositorio](src/server/stock/repository.ts) · [Transacciones](src/server/prisma.ts) · [Rutas Stock](src/server/stock/routes.ts) · [Rutas contables](src/server/accounting/routes.ts)

## D05 · Recetas versionadas y cierre de lotes por kg

**Estado.** Vigente. Ratificación de las diferencias con el PDF pendiente.

**Contexto y decisión.** Cada lote referencia una versión de receta. Validar e iniciar comprueban disponibilidad. Al cerrar, se registra el consumo real, la merma y el producto apto. El sistema actual opera en kg con hasta tres decimales para el producto y admite cierre en cero con causa. Para materias primas emplea su unidad base y controla si admite fracciones.

**Consecuencia.** Las versiones históricas conservan la fórmula aplicada y el saldo puede variar entre el inicio y el cierre. El PDF describe unidades producidas enteras, conversión y tolerancias. Cualquier cambio requiere ratificar esas diferencias y decidir cómo tratar indivisibles y lotes descartados. [README](README.md#criterios-operativos) · [Producción](src/server/stock/production.ts) · [CORE, pp. 24–25](src/imports/SIG_Churrinhos.pdf#page=24) · [CU-STK-03/04, pp. 36–37](src/imports/SIG_Churrinhos.pdf#page=36)

## D06 · Caja en ARS y balances mensuales por versión

**Estado.** Vigente. Ratificación de criterios de recálculo pendiente.

**Contexto y decisión.** Compras y ventas afectan inventario al confirmar. Los balances reconocen caja efectiva. El descuento se aplica al subtotal de productos y el envío cobrado se suma al total comercial. El costo interno de envío genera un egreso. Las compensaciones económicas restan de su columna original. El balance general utiliza la última versión generada de cada mes seleccionado más el patrimonio inicial.

**Consecuencia.** Un movimiento posterior puede desactualizar la última versión sin alterar su registro. Generar otra versión incorpora el cambio. Calcular sobre fechas parciales, actualizar automáticamente tras una anulación o descartar versiones desactualizadas cambiaría el contrato actual. [README](README.md#criterios-operativos) · [Reglas contables](src/domain/accounting.ts) · [Operaciones](src/server/accounting/operations.ts) · [Reportes](src/server/accounting/reports.ts)

## D07 · Consolidación incremental

**Estado.** Propuesta.

**Contexto.** Las pruebas automáticas combinan dominio activo y servicios del PMV. El seed, algunos tipos y el script de reset siguen acoplados a partes heredadas. Hay consultas cuyo costo se desconoce para el volumen objetivo.

**Decisión propuesta.** Hacer reproducibles los flujos HTTP y corregir los casos observados. Extraer contratos y fuentes de datos a medida que se modifican sus recorridos. Medir las consultas antes de elegir un cambio de persistencia, paginación o infraestructura.

**Criterio de revisión.** Revisar la propuesta con los resultados de pruebas y mediciones y repasar las dependencias efectivas antes de retirar componentes. [Hoja de ruta](ROADMAP.md)

## Decisiones abiertas

| Tema | Resolución pendiente |
| --- | --- |
| Autorización y privacidad | Definir capacidades del perfil de ajuste, las vías de cobro y la proyección de costos y proveedores. T02 y T06. |
| Producción, stock y fechas | Acordar conversión, merma, descarte de lotes, reservas, techo de indivisibles, planilla y tratamiento de retroactivos. T04, T05, T07 y T08. |
| Saldos y recurrencias | Acordar recálculo, períodos admitidos y automatización de vencimientos. T09. |
| Recuperación y reenvíos | Acordar comportamiento ante fallos de SMTP y respuestas perdidas en mutaciones contables. T10 y T12. |
| Operación | Definir volumen objetivo y ambiente de producción, y fijar criterios de recuperación, respaldo y medición. T13 y T15. |

Al ratificar una decisión, registrar el contexto, la fecha, las consecuencias y la referencia a la implementación o verificación. Los criterios de cierre de las tareas están en [TODO.md](TODO.md).
