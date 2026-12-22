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

## D05 · Recetas versionadas y cierre en unidad base

**Estado.** Vigente. Ratificación de las diferencias con el PDF pendiente.

**Contexto y decisión.** Cada lote referencia una versión de receta. Validar e iniciar comprueban disponibilidad. Al cerrar, se registra el consumo real, la merma y el producto apto. Se conservan kg con tres decimales y unidades enteras. Se admite cierre en cero con consumo, sin causa obligatoria. Para materias primas emplea su unidad base y controla si admite fracciones.

**Consecuencia.** Las versiones históricas conservan la fórmula aplicada y el saldo puede variar entre el inicio y el cierre. El techo de los insumos indivisibles se aplica al cociente exacto. No hay reserva al iniciar. Si se cancela una tanda iniciada solo se descuenta lo irrecuperable. [README](README.md#criterios-operativos) · [Producción](src/server/stock/production.ts) · [CORE, pp. 24–25](src/imports/SIG_Churrinhos.pdf#page=24) · [CU-STK-03/04, pp. 36–37](src/imports/SIG_Churrinhos.pdf#page=36)

## D06 · Caja en ARS y balances mensuales por versión

**Estado.** Vigente. Ratificación de criterios de recálculo pendiente.

**Contexto y decisión.** Compras y ventas afectan inventario al confirmar. Los balances reconocen caja efectiva. El descuento se aplica al subtotal de productos y el envío cobrado se suma al total comercial. El costo interno de envío genera un egreso. Las compensaciones económicas restan de su columna original. El balance general utiliza la última versión generada de cada mes seleccionado más el patrimonio inicial.

**Consecuencia.** Un movimiento posterior puede desactualizar la última versión sin alterar su registro. Generar otra versión incorpora el cambio. Calcular sobre fechas parciales, actualizar automáticamente tras una anulación o descartar versiones desactualizadas cambiaría el contrato actual. [README](README.md#criterios-operativos) · [Reglas contables](src/domain/accounting.ts) · [Operaciones](src/server/accounting/operations.ts) · [Reportes](src/server/accounting/reports.ts)

## D07 · Consolidación incremental

**Estado.** Propuesta.

**Contexto.** Las pruebas automáticas combinan dominio activo y servicios del PMV. El seed, algunos tipos y el script de reset siguen acoplados a partes heredadas. Hay consultas cuyo costo se desconoce para el volumen objetivo.

**Decisión propuesta.** Hacer reproducibles los flujos HTTP y corregir los casos observados. Extraer contratos y fuentes de datos a medida que se modifican sus recorridos. Medir las consultas antes de elegir un cambio de persistencia, paginación o infraestructura.

**Criterio de revisión.** Revisar la propuesta con los resultados de pruebas y mediciones y repasar las dependencias efectivas antes de retirar componentes. [Hoja de ruta](ROADMAP.md)

## D08 · Gestión comercial y trazabilidad

**Candidata del 20 de diciembre.** Un documento JSON versionado y validado con Zod mantiene juntas políticas que se deben restaurar de manera atómica. Frente a una tabla genérica de pares clave y valor, el esquema permite detectar campos desconocidos y validar el orden de los descuentos. Las entidades y relaciones operativas siguen en Prisma. La revisión evita sobrescribir una actualización concurrente. Cada diferencia tiene auditoría. El archivo es reutilizable en la misma base, ya que una excepción referencia el ID local de versión de receta.

- **Alcance.** Seguridad asigna consulta, edición, importación, exportación y restauración. Confirmación conjunta para cambios que habilitan negativos, modifican descuentos, permiten omitir cliente o cambian aprobaciones. Afectan existencias, importes o controles de la operación. Columnas, motivos y umbrales informativos se aplican sin otro diálogo.
- **Producción.** Se conservan al iniciar costos de referencia y tolerancias efectivas. La excepción por versión de receta prevalece sobre la global, incluso en cero. Umbrales de pérdida y desvío quedan sin activar hasta definirlos. Pérdida porcentual sobre cantidad prevista del mismo insumo o producto. Desvío absoluto respecto de la estimación ajustada si es positiva. Una receta proporcional admite estimar a partir del insumo útil con tope en el plan. Se redondea hacia abajo para el producto entero. En insumos indivisibles se solicita el dato real. Se permite superar el plan.
- **Existencias.** El mínimo por artículo gobierna también el aviso. Cada salida consulta la política vigente al contabilizar, aunque el lote se iniciara antes. Con negativos desactivados se bloquea la salida que los genere o agrave. Un ingreso puede recuperar parte del faltante. Activarlos habilita una excepción explícita sobre agotados en venta y conserva la trazabilidad de saldos. No se valúan faltantes. Un sistema de costo real requeriría elegir cómo regularizar al reponer o diferir la valoración.
- **Importes.** El total acordado prevalece en cada línea. Una referencia ausente permite carga manual y cero es un precio válido. El catálogo no cambia. El descuento explícito continúa sujeto al perfil. Se conserva el contrato unitario para integraciones anteriores. No hay tarifa por cliente o proveedor. El proveedor habitual es una sugerencia.
- **Correcciones.** Se admiten cambios de cantidad e importe sobre los renglones originales. Descuento y envío se conservan. Se registra la diferencia de contado a fecha operativa de la corrección. En crédito se mantiene lo cobrado y se reintegra solo el exceso. El medio se sugiere cuando el original es único. Se conservan ambas versiones, actor y motivo. Reasignar cliente requiere una decisión independiente de Auditor o Administrador con permiso. La bitácora vincula la venta y la revisión.
- **Indicadores.** Se atribuye al producto su parte del descuento según subtotales acumulados redondeados a centavos. Se excluyen fletes y ventas anuladas. El cambio comercial se refleja en la fecha de venta y la diferencia de caja en la fecha de registro. El calendario de Rosario usa extremos inclusivos. Semana desde el lunes, mes desde el día uno, ambos hasta hoy. Últimos tres meses usa los tres meses completos anteriores.
- **Alcance contable pendiente.** D06 cubre caja y versiones mensuales. El modelo carece de períodos bloqueados, reapertura formal y plan de cuentas de partida doble. Una alternativa es agregar bloqueo y reapertura auditada a los balances de caja, definiendo qué fecha rige. Llevar mayor y pérdidas contables requiere además definir cuentas, contrapartidas y método de valuación. El costo de pérdida disponible es analítico y no modifica el costo de producto.

## D09 · Recuperación, auditoría y entorno de desarrollo

**Vigente desde el 21 de diciembre de 2026.** Las respuestas públicas de recuperación mantienen texto y estado uniformes para direcciones válidas. Se sugiere registrarse condicionalmente. Desde el 22 de diciembre, el servidor de desarrollo local permite distinguir un correo inexistente, una cuenta no habilitada para el trámite, una solicitud reciente y una solicitud aceptada. Esta excepción revela la existencia de cuentas a quienes acceden al entorno de desarrollo. Requiere mantener privado el acceso, incluidos los túneles. Se desactiva con `SIG_RECOVERY_HINTS=0`. Esta resolución del conflicto entre orientar al usuario y evitar enumeración sigue la [guía de OWASP sobre recuperación](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html). Para la clave administrativa se exige gestión de roles y usuarios, con revocación y renovación obligatoria.

El evento de negocio da contexto y los disparadores guardan los cambios de la solicitud dentro de la transacción. Se seleccionan campos por tabla para limitar la captura de datos personales y excluir secretos. La [guía de registro de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) orienta esta decisión. Cada tabla nueva que requiera historial necesita una revisión de sus columnas.

El calendario operativo de Rosario se centraliza en [operatingCalendar](src/domain/operatingCalendar.ts). Los filtros contables seleccionan comprobantes enteros para conservar el importe y la relación con la caja. Los artículos se filtran por tipo y código. La presentación anterior queda como dato histórico.

Para desarrollo se eligió [Adminer](https://www.adminer.org/) por la posibilidad de reutilizar los usuarios PostgreSQL en un contenedor independiente. [Mailpit](https://mailpit.axllent.org/docs/install/docker/) usa dos puertos publicados en loopback. La gestión de estos servicios queda fuera del inicio productivo.

## D10 · Kilogramos, insumos y accesos al panel

**Unidad de operación.** Los productos terminados usan precios por kg y cantidades con tres decimales para el control de stock, la receta, el objetivo y el cierre. Los importes monetarios se guardan con dos decimales. Las materias primas conservan su unidad base. La entrada opcional en piezas requiere un entero positivo y el peso unitario del catálogo. La API vuelve a calcular el peso y rechaza un objetivo incompatible. Un cambio en el peso solo afecta conversiones futuras.

La migración `20261222000100_productos_kg` convierte las cantidades de productos antes registrados en unidades, divide el precio y el costo unitarios por el factor en kg y conserva los subtotales e importes acordados. Una cantidad que perdería precisión hace fallar la transacción. Cada producto convertido recibe una correlación de auditoría. Se conservan los códigos de lote, las versiones de receta y los documentos de revisiones anteriores. El campo histórico de presentación sigue disponible por compatibilidad.

**Indicadores.** El desglose de materia prima usa los comprobantes completos de compras vigentes, incluidos los adicionales. Los conceptos sin artículo se agrupan por separado. Para un insumo se seleccionan lotes según la receta de cada lote. El gráfico de producción individual se limita a los cierres vigentes más recientes según el límite configurado. El listado detallado permite ver el resto del período.

**Auditoría.** El cliente cancela las lecturas de efectos descartados antes de hacer la solicitud. Recuperar el foco revalida la sesión. Una apertura de vista, un cambio de filtro o una actualización deliberada siguen originando consultas auditables independientes.

## Decisiones abiertas

| Tema | Resolución pendiente |
| --- | --- |
| Autorización y privacidad | Definir capacidades del perfil de ajuste, las vías de cobro y la proyección de costos y proveedores. T02 y T06. |
| Producción, stock y fechas | Acordar conversiones adicionales, reservas, planilla y tratamiento de retroactivos. T04, T07 y T08. |
| Saldos y recurrencias | Acordar recálculo, períodos admitidos y automatización de vencimientos. T09. |
| Recuperación y reenvíos | Acordar comportamiento ante fallos de SMTP y respuestas perdidas en mutaciones contables. T10 y T12. |
| Operación | Definir volumen objetivo y ambiente de producción, y fijar criterios de recuperación, respaldo y medición. T13 y T15. |

Al ratificar una decisión, registrar el contexto, la fecha, las consecuencias y la referencia a la implementación o verificación. Los criterios de cierre de las tareas están en [TODO.md](TODO.md).
