# Verificación de los entregables SIG Churrinhos

Registro histórico de verificación de los entregables. Las ejecuciones indicadas corresponden a revisiones anteriores. La edición anterior de 57 páginas ubica G02 en la p. 9, N00 en la p. 19, N01 en la p. 26, N02 en la p. 33, N03 en la p. 43 y el plan mínimo en la p. 55. Para la preparación y las pruebas actuales consultá la guía vigente. [PDF vigente, edición 1.1](../src/imports/SIG_Churrinhos.pdf) · [Guía de pruebas](../testing.md) · [Defensa](defensa.md)

## Pendientes del primer entregable detectados en el PMV

| Requerimientos | Cobertura de partida | Trabajo necesario para cerrar el flujo |
| --- | --- | --- |
| RF-SEG-01/02/05/07 | Login de demostración, cierre, expiración y bloqueo simulados en el navegador | Validación y permisos en servidor, hash seguro, sesiones persistentes y bloqueo registrado |
| RF-SEG-03/04/06/09 | Estado de usuarios, creación de roles, permisos directos y consulta local de eventos | Alta y edición de cuentas, modificación de roles compuestos, recuperación de contraseña, bitácora compartida y consulta de sesiones por auditor |
| RF-STK-01/02/04/05/06 | Catálogo de ejemplo, planillas mensuales y servicio de movimientos básicos | Alta, edición y desactivación de artículos con unidad y stock mínimo, carga inicial y movimientos confirmados sobre existencias persistentes |
| RF-STK-03/07/08 | Recetas precargadas, cálculo de insumos y finalización de lotes en un paso | Versionado de recetas, transición explícita de lotes, persistencia de consumos reales y mermas, cierre atómico e historial |
| RF-STK-09/10 | Fábrica de movimientos y saldos de ejemplo | Compensaciones enlazadas al origen, anulación cuando el saldo lo permite y consulta del recorrido por artículo o lote |

## Contraste histórico por módulo

| Referencia | Comprobación en el sistema |
| --- | --- |
| Seguridad, N01 | `Usuario`, `Rol`, `Permiso`, `Sesion` y `EventoAuditoria` se persisten en PostgreSQL. La secuencia de login comprueba credenciales, habilitación y bloqueo antes de emitir una sesión. La autorización recompone los roles como Composite y el auditor consulta sesiones y cambios. |
| Stock y Producción, N00 y N02 | El catálogo diferencia materia prima y producto. El lote conserva la versión de receta utilizada y aplica transiciones de planificación, validación, ejecución, merma, finalización y corrección. El cierre persiste consumos reales, ingreso de producto, saldos y auditoría en una transacción. Los ajustes y anulaciones crean movimientos con referencia al original. |
| Contabilidad, N03 | Todos los tipos de operación tienen un identificador, autor y estado. Los detalles, envíos, descuentos y movimientos conservan su vínculo con la operación. Compras y ventas invocan el repositorio de stock en la misma transacción. El balance general compone balances mensuales guardados y patrimonio inicial. |
| Arquitectura y persistencia, N05 y N06 | React presenta formularios y consultas. Los servicios de aplicación en `src/server` validan permisos y coordinan transacciones. Las clases del dominio implementan Composite, State y la fábrica de movimientos. El repositorio de stock y Prisma convierten entidades y valores decimales al modelo relacional. |

## Cobertura funcional de Contabilidad

| Caso de uso | Flujo a comprobar |
| --- | --- |
| CU-CON-01 / RF-CON-01 · Compra | Cargar proveedor y líneas inventariables o de gasto, confirmar y comprobar el documento, el egreso según pago y el ingreso de insumos. |
| CU-CON-02 / RF-CON-02 · Venta | Cargar cliente opcional y productos, confirmar con stock disponible y comprobar el documento, el ingreso según cobro y la salida de productos. |
| CU-CON-03 / RF-CON-03 · Egreso | Registrar categoría, medio de pago, concepto y monto. Revisar recurrencia y la compensación de una anulación. |
| CU-CON-04 / RF-CON-04 · Ingreso | Confirmar un ingreso extraordinario o vincular un cobro pendiente y comprobar la referencia al origen. |
| CU-CON-05 / RF-CON-05 · Envío y descuento | Revisar la suma del envío, el descuento fijo o porcentual y el permiso que autoriza aplicarlo. |
| CU-CON-06 / RF-CON-06 · Movimientos económicos | Combinar período, tipo, categoría, estado y medio de pago. Abrir el origen y descargar la consulta. |
| CU-CON-07 / RF-CON-07 · Balance mensual | Confirmar un período con ingresos de 100 y egresos de 60 para obtener un resultado de 40 y abrir sus movimientos. |
| CU-CON-08 / RF-CON-08 · Balance general | Consultar los meses generados, aplicar un intervalo y cotejar patrimonio inicial más ingresos acumulados menos egresos acumulados. |

El dashboard reúne existencias y alertas de productos e insumos, producción y el resumen de compras, ventas, ingresos y egresos del período. El servidor usa los permisos del usuario para controlar qué consultas puede ejecutar.

## Pruebas de aceptación

| Identificador del plan mínimo, p. 55 en la edición anterior | Resultado esperado | Comprobación histórica |
| --- | --- | --- |
| PT-SEG-01 a PT-SEG-03 | Credenciales válidas, bloqueo por fallos y rechazo directo de operaciones sin permisos | Prueba HTTP contra PostgreSQL. Se comprobó también la asignación de roles y la autorización de auditoría y sesiones. |
| PT-STK-01 y PT-STK-02 | Carga inicial coherente y rechazo de salida sin saldo | Prueba HTTP contra PostgreSQL. Se verificaron la unicidad de la carga y la integridad del saldo ante salidas simultáneas. |
| PT-STK-03 a PT-STK-06 | Cierre completo, reversión total ante un fallo, merma enlazada y corrección con origen preservado | Prueba HTTP contra PostgreSQL. Se forzó un fallo después del primer consumo y se comprobó la reversión de los cambios. Se verificó que las cantidades con merma se descontaran una sola vez y que la anulación conservara los movimientos originales. |
| PT-CON-01 y PT-CON-02 | Coincidencia entre operación económica y movimiento de inventario | Prueba HTTP con PostgreSQL. Las compras y ventas modificaron el stock y la caja según sus pagos. Un fallo en la segunda línea de cada operación revirtió la primera. Se comprobó el rechazo de un segundo pago concurrente y la compensación de una operación anulada. |
| PT-CON-03 | Balance mensual coherente con ingresos y egresos | Prueba HTTP con PostgreSQL. Se conciliaron las sumas con el detalle y el saldo general, se verificaron los valores cero de un mes vacío y se comprobó que un asiento posterior marca la versión vigente como desactualizada y conserva la anterior. |

La prueba de seguridad se ejecutó con PostgreSQL y entrega SMTP a Mailpit. Incluyó alta y verificación de correo, enlace de un solo uso, invitación, comprobación y cambio de contraseña, recuperación personal y administrativa, revocación de sesiones, bloqueo temporal, herencia de permisos y exportación filtrada de auditoría. Se comprobó que el servidor registra las operaciones rechazadas por permisos.

En Chrome se verificó el recorrido desde el inicio de sesión hasta el cierre de un lote, con alta de artículo, carga inicial, validación de disponibilidad y consulta de consumos y movimientos del lote.

La aceptación contable también verificó compra mixta, venta y cobros parciales, ingreso vinculado sin duplicación, descuento por permiso, envío separado, confirmación de un egreso recurrente, exportación filtrada y acceso de solo lectura para Auditor.

En Chromium se verificaron las pantallas de administración, inventario, producción por etapas, dashboard, compras, ventas, recurrencias, balances con acceso al origen y exportaciones. La vista móvil del Auditor presentó controles de consulta.
