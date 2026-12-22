# Pruebas manuales de SIG-Churrinhos

Guía para verificar Seguridad, Stock, Producción y Contabilidad en una instalación de demostración. Los resultados de cada caso son esperados. Registrá el resultado observado al ejecutar el recorrido. Las referencias `PT-*` corresponden al [plan mínimo del PDF local, p. 74](src/imports/SIG_Churrinhos.pdf#page=74).

## Preparar el entorno

Usá Node.js 22 LTS desde 22.12, una base PostgreSQL exclusiva de pruebas y Mailpit para capturar correos. Para una instalación de prueba nueva, copiá `.env.example` a `.env` si el archivo todavía no existe. Verificá que apunte a la base y al servicio SMTP de prueba antes de migrar o cargar datos. [Arranque y configuración](README.md#ejecutar-en-desarrollo)

```bash
npm ci
npm run dev:services
npm run db:migrate
npm run db:seed:demo
npm run dev
```

Abrí la [aplicación](http://localhost:8443) y [Mailpit](http://localhost:58025). [La comprobación de salud de la API](http://localhost:3001/api/health) debe devolver `{"status":"ok"}`. La carga demo crea las cuentas y datos de muestra. En una base reutilizada conserva las contraseñas y roles que ya existen.

Elegí un identificador corto para cada corrida, por ejemplo `QA01`. Reemplazalo al repetir las pruebas para que códigos, referencias y correos sean únicos. Usá perfiles de navegador separados para mantener sesiones simultáneas. Confirmá las fechas según el día operativo de Rosario.

En los filtros **Desde** y **Hasta** vacíos, comprobá que se vea la fecha de hoy como ayuda. Aplicá los filtros sin elegir una fecha y verificá que el listado siga sin restricciones por fecha. Elegí una fecha desde el calendario y limpiá el filtro para comprobar que la ayuda vuelva a aparecer.

Prepará bases separadas para los recorridos que modifican datos y la demostración de tres meses.

| Preparación | Casos |
| --- | --- |
| Base de prueba con migraciones y `db:seed:demo` | Seguridad, Stock y Producción, más CON-01 a CON-09. Para Contabilidad reservá dos meses completos vacíos. |
| Base anterior con `db:seed:showcase` en una instancia de demostración dedicada | HIS-01 y PAN-01 a PAN-03. Los períodos históricos ya tienen asientos y balances. |
| Base exclusiva y descartable para reinicialización, por ejemplo `sig_churrinhos_reset_test` | DB-01 y la prueba automática de reset. |

### Pruebas automatizadas

`npm run typecheck`, `npm test`, `npm run build` y `npm exec -- prisma validate` verifican tipos, casos locales, compilación y esquema. El proyecto tiene un comando de formato y carece de script de lint. En cada base de integración, corré primero la migración y el seed inicial con su `DATABASE_URL`. Usá variables con URLs de prueba, mediante el entorno de la terminal.

```bash
SIG_TEST_DATABASE_URL='<base de seguridad y dashboard, terminada en _test>' \
SIG_TEST_SMTP_URL='smtp://127.0.0.1:51025' SIG_TEST_MAILPIT_URL='http://127.0.0.1:58025' \
npm test -- --no-file-parallelism src/server

SIG_TEST_SHOWCASE_URL='<base histórica aislada>' npm test -- prisma/showcase.integration.test.ts
SIG_RESET_TEST_DATABASE_URL='<base exclusiva terminada en _reset_test>' npm test -- prisma/reset.test.ts
```

La suite de auditoría levanta la API y Vite en puertos temporales. Las suites de Seguridad crean cuentas sintéticas y conservan la bitácora en la base de pruebas. Al reutilizar la misma base y sus cuentas iniciales, ejecutá los archivos de integración en serie. Los casos de concurrencia siguen enviando sus solicitudes simultáneamente dentro de la prueba. El caso de SMTP valida los mensajes en Mailpit si están configuradas ambas variables.

## Cuentas de demostración

Las seis cuentas de una base demo nueva usan la contraseña **`SigDemo!2026`**. Ingresá con el usuario o su correo. Estas credenciales corresponden al seed de pruebas. [Seed de Seguridad](src/server/security/seed.ts)

| Usuario | Correo | Rol | Qué comprobar |
| --- | --- | --- | --- |
| `admin` | `admin@sig.local` | Administrador | Administración y acceso a todos los módulos. |
| `stock` | `stock@sig.local` | Responsable de Stock | Catálogo, carga inicial, movimientos, ajustes y trazabilidad. |
| `produccion` | `produccion@sig.local` | Responsable de Producción | Recetas, lotes y consulta de stock. |
| `auditor` | `auditor@sig.local` | Auditor | Consulta de usuarios, sesiones, auditoría, stock, lotes y contabilidad. |
| `contable` | `contable@sig.local` | Contable | Compras, ventas, movimientos de caja y balances. |
| `vendedor` | `vendedor@sig.local` | Vendedor | Consulta de catálogo y registro de sus ventas, con descuento máximo de 5%. |

## Primera devolución · Seguridad, Stock y Producción

### Seguridad

Probá las operaciones que cambian credenciales, permisos o política con una cuenta sintética, por ejemplo `qa01` y `qa01@example.test`. Mailpit debe capturar los mensajes de esa dirección. [Casos de uso de Seguridad, N01](src/imports/SIG_Churrinhos.pdf#page=40)

| Caso | Pasos | Resultado esperado |
| --- | --- | --- |
| SEG-01 · Inicio y cierre · CU-SEG-01, CU-SEG-02, PT-SEG-01 | Entrá con `stock`, recargá, pulsá **Salir** y recargá otra vez. Repetí el inicio con el correo de `auditor`. | El usuario autenticado conserva la sesión al recargar y ve los módulos de su rol. Después de salir vuelve al login. La auditoría conserva los accesos y cierres. |
| SEG-02 · Alta y verificación | Desde el login elegí **Crear cuenta**, completá los datos sintéticos y usá una contraseña de al menos 12 caracteres con letras y números. Intentá entrar antes de verificar. Abrí el mensaje en Mailpit, confirmá **Verificar correo** en la app y volvé a abrir el enlace. | El login previo a la verificación es rechazado. El enlace funciona una vez. Después de verificar, la cuenta puede iniciar sesión y ve el panel común sin los módulos protegidos hasta recibir permisos. |
| SEG-03 · Bloqueo · PT-SEG-02 | Consultá en **Seguridad → Sesiones y política** el límite vigente. Intentá ingresar a la cuenta de prueba con clave incorrecta hasta alcanzarlo. Probá con la clave correcta durante el bloqueo y luego del tiempo configurado o de un desbloqueo administrativo. | La cuenta se bloquea para ambos intentos durante el período configurado. Después del desbloqueo, la clave correcta vuelve a funcionar. El rechazo y el bloqueo figuran en auditoría. |
| SEG-04 · Recuperación y cambio de contraseña · CU-SEG-05 | Con la cuenta de prueba abierta en otro perfil de navegador, pedí un enlace desde **Olvidé mi contraseña**. Abrí el mensaje de Mailpit, guardá una clave nueva, repetí el enlace y probá la clave anterior. Luego comprobá y cambiá la clave desde **Mi cuenta**. | El enlace ya usado es rechazado. La clave anterior deja de funcionar y la sesión anterior vence al recargar. El cambio desde Mi cuenta requiere la clave actual y vuelve al login con la clave nueva. |
| SEG-05 · Roles y permisos · CU-SEG-04, PT-SEG-03 | Como `admin`, creá un rol de prueba en **Roles y permisos** que incluya a Responsable de Stock. Asignalo a la cuenta sintética en **Acceso por usuario**. Refrescá esa sesión. Quitá el rol y repetí la consulta. | Acceso efectivo muestra los permisos heredados. Stock aparece con el rol y desaparece después de retirarlo, si la cuenta no tiene otras asignaciones aplicables. |
| SEG-06 · Administración de usuarios · CU-SEG-03 | Como `admin`, usá **Usuarios → Invitar usuario** con otra cuenta de prueba. Completá la invitación en Mailpit. Editá su nombre, inactivala con motivo y probá que no pueda entrar. Reactivala y probá **Restablecer contraseña**. Repetí con **Enviar enlace por correo**. | Los cambios y motivos aparecen en auditoría. Durante la inactivación se rechaza el login. La contraseña temporal exige renovación. La segunda acción envía un enlace administrativo. Ambas revocan sesiones y enlaces anteriores. |
| SEG-07 · Sesiones y política | Anotá la política inicial. En la base de prueba configurá 3 intentos fallidos, 1 minuto de bloqueo y sesiones de 1 hora. Guardá la política, repetí SEG-03 y consultá el vencimiento de una sesión nueva. Revocá esa sesión con **Cerrar sesión** en la vista administrativa y restaurá la política anotada. | La sesión nueva tiene la duración configurada. La sesión revocada figura cerrada y exige login al recargar en el otro perfil. El cambio de política y la revocación quedan auditados. |
| SEG-08 · Auditoría y control del servidor · CU-SEG-06, PT-SEG-03 | Como `vendedor`, comprobá que Seguridad no figure en el menú y abrí `http://localhost:8443/api/security/audit` en ese mismo perfil. Luego, como `auditor`, filtrá la bitácora por acción o usuario y exportá el CSV. | La consulta directa de vendedor devuelve HTTP 403. Auditor puede consultar sesiones, filtrar y exportar su bitácora, sin acceder a los controles de edición. El CSV corresponde al filtro aplicado. |

### Regresiones de Seguridad y Producción

| ID y precondiciones | Acciones y resultado esperado | Evidencia |
| --- | --- | --- |
| SEG-09 · `admin`, base inicial y cuenta sintética con tres roles y tres permisos directos | 1. En **Acceso por usuario**, pulsá el nombre y desmarcá el rol del medio. Revisá los cambios y cancelá. Recargá para comprobar que conserva sus asignaciones. 2. Repetí y elegí **Confirmar y guardar**. 3. Quitá permisos directos en corridas separadas. 4. Comprobá que un permiso aportado por dos roles o asignado de forma directa y heredada sigue vigente al retirar una sola fuente. | Captura de Roles y Permisos, estado heredado y revisión de cambios. Acciones registradas en auditoría y asignaciones persistidas al recargar. |
| SEG-09A · `admin`, otra cuenta activa sin roles y una sesión abierta como esa cuenta | 1. Abrí **Seguridad → Acceso por usuario** y pulsá el nombre de la cuenta. 2. Marcá **Consultar stock (`STK_ITEMS_VER`)**, elegí **Revisar cambios** y **Confirmar y guardar**. 3. Recargá la vista administrativa y la sesión destinataria. Debe quedar una sola asignación directa y abrirse **Stock → Productos** y **Materias primas**, con escritura rechazada en la API. 4. Quitá la asignación desde el mismo editor y actualizá la sesión destinataria. Stock desaparece si la cuenta carece de otra concesión aplicable. | HTTP 204 de asignación, fila de acceso, lectura 200, escritura 403 y evento `ASIGNAR_PERMISO_DIRECTO`. |
| SEG-10 · `admin`, cuenta de correo inédita y Mailpit de pruebas | 1. Invitá a la persona y abrí el mensaje **Te invitaron a formar parte de SIG-Churrinhos**. 2. Probá **Aceptar invitación**, configurá la contraseña y repetí el enlace. 3. Desde **Olvidé mi contraseña**, pedí otro correo y usá su enlace. 4. Probá el restablecimiento administrativo y el cambio autenticado por separado. Los enlaces corresponden a su propósito, caducan y se consumen una vez. El cambio autenticado requiere contraseña actual. | Asunto, texto y HTML sin URL con token. Captura de estado del enlace usado y entradas de auditoría. |
| SEG-11 · `admin` y cuenta de prueba activa en otro navegador | 1. Desplazate hasta la fila y pulsá **Editar**. Verificá los datos precargados y cancelá. 2. Cambiá el nombre, actualizá el navegador y comprobá que se guardó. 3. Inactivá, probá primero sin motivo y luego con motivo. 4. Recargá la sesión anterior, probá login y filtrá **Inactivos** para reactivar. 5. Probá el login de nuevo y el rechazo de la sesión original incluso reactivada la cuenta. | Captura del diálogo y del filtro, motivo en bitácora y estados HTTP del login y de la sesión anterior. |
| SEG-12 · `vendedor`, `auditor`, `admin` y navegador sin sesión o cookie inválida | 1. Abrí las herramientas de red. 2. Consultá `/api/security/audit` con cada perfil tanto en Vite como en el puerto directo de API. 3. Confirmá 403 y `PERMISO_DENEGADO` para Vendedor, 200 con eventos para Auditor y Administrador, y 401 con `SESION_REQUERIDA` sin sesión. | Estado y JSON de cada solicitud, sin encabezados de sesión. |
| PRD-01 · `admin`, cuenta activada sin roles y `LOT-DEMO-001` | 1. Entrá con la cuenta sin permisos y cotejá que no vea Producción. 2. Otorgá solo `PRD_LOTES_VER`, actualizá la sesión y buscá `LOT-DEMO-001` por texto y estado. Abrí su detalle. 3. Verificá filtros, consumos y versión de receta. Probá una mutación con esa sesión y confirmá 403. 4. Revocá el permiso. Repetí con el permiso heredado y con ambas concesiones para confirmar que alcanza una sola. | Captura de Lotes y detalle, 403 de escritura y permisos efectivos de cada variante. |

### Stock y Producción

### Datos de prueba

Como `admin` o `stock`, creá en **Stock → Materias primas** los artículos `QA01-HAR` (Harina de prueba) y `QA01-AZU` (Azúcar de prueba), ambos en kg, con stock mínimo 1 kg. En **Stock → Productos**, creá `QA01-PRO` (Churrinhos de prueba), unidad kg, presentación Bolsa, sabor Prueba, peso unitario de 0,250 kg y stock mínimo 1 kg. Usá costo de referencia 0 para estos artículos. [Stock y Producción, N02](src/imports/SIG_Churrinhos.pdf#page=48)

### STK-01 · Catálogo y carga inicial

Cubre CU-STK-01, CU-STK-02, CU-STK-04 y PT-STK-01.

1. Intentá crear otro artículo con el mismo código y verificá el rechazo. Editá el nombre de un artículo de prueba y verificá el cambio en el catálogo.
2. En **Stock → Movimientos → Nuevo movimiento**, registrá **Stock inicial** de 5 kg para cada materia prima, con un motivo que incluya `QA01`. El producto queda en cero.
3. Consultá el catálogo y el historial. Volvé a abrir el formulario de carga inicial e intentá seleccionar uno de los insumos cargados.

**Esperado.** Hay un movimiento inicial por insumo, de 0 a 5 kg. Una segunda carga inicial no está disponible para el mismo artículo. El catálogo muestra 5 kg por insumo y alerta de falta de stock para el producto.

### STK-02 · Rechazo por stock insuficiente

Cubre CU-STK-05 y PT-STK-02.

Sobre `QA01-HAR`, intentá una **Salida manual** de 6 kg con motivo. Consultá el saldo y el historial luego del rechazo.

**Esperado.** La operación informa el faltante. Se conservan los 5 kg y la cantidad de movimientos del artículo.

### STK-03 y STK-05 · Receta, lote y merma

Cubren CU-STK-03, CU-STK-07, CU-STK-08, PT-STK-03 y PT-STK-05.

1. Como `produccion` o `admin`, publicá en **Producción → Recetas → Nueva receta** una fórmula de 4 kg de producto, 2 kg de harina y 1 kg de azúcar.
2. En **Producción → Lotes → Nuevo lote**, guardá un borrador de 12 kg y pulsá **Validar y confirmar**. La harina requerida es de 6 kg y solo hay 5.
3. Corregí el borrador a 4 kg de objetivo, validalo y pulsá **Iniciar producción**. Revisá que el inicio conserve los saldos.
4. En **Merma opcional**, elegí harina, indicá 0,250 kg de pérdida dentro de 2 kg de consumo y registrá 1 kg de azúcar. Editá el resultado real a 3,750 kg. Pulsá **Finalizar**.

**Esperado.** El primer intento deja el lote rechazado por faltante. El segundo permite iniciar y cerrar. Tras finalizar, quedan 3 kg de harina, 4 kg de azúcar y 3,750 kg de producto. En el lote se ven salidas de harina de 1,750 kg de consumo útil y 0,250 kg de merma, salida de azúcar de 1 kg e ingreso de producto de 3,750 kg. La diferencia de rendimiento no agrega otro descarte.

### STK-04 · Cierre rechazado sin efectos parciales

Cubre PT-STK-04. Ejecutalo después de STK-03 y antes de anular su lote.

1. Con `produccion`, iniciá otro lote de 4 kg con la misma receta. Dejá abierto el formulario de cierre con la disponibilidad calculada.
2. En otro navegador, usá `stock` para registrar una salida manual de los 4 kg restantes de azúcar y anotá el número de ese movimiento.
3. En la primera sesión, intentá confirmar el cierre con 2 kg de harina y 1 kg de azúcar. Revisá el detalle y el historial de stock.
4. Para continuar con los demás casos, anulá solo la salida manual de azúcar con **Corregir → Anular movimiento**.

**Esperado.** El lote sigue sin finalizar. La harina permanece en 3 kg, el azúcar queda en 0 hasta revertir la salida manual y el producto sigue en 3,750 kg. El segundo lote carece de movimientos de cierre. Si la vista actualiza el faltante y evita enviar la solicitud, registrá la validación de pantalla como aprobada y la comprobación del rollback en servidor como pendiente. [Regresión de cierre](src/server/stock/yield.integration.test.ts)

### STK-06 · Ajustar y anular sin perder el historial

Cubre CU-STK-09 y PT-STK-06.

1. Como `admin`, abrí el lote finalizado de STK-03 y elegí **Ajustar movimiento**. Seleccioná el ingreso de producto y registrá una entrada de 0,250 kg con motivo.
2. Verificá el estado **Ajustado**, el ingreso original y la corrección asociada. Luego usá **Anular lote** con motivo.
3. Comprobá que se conservan los movimientos originales y el vínculo de cada compensación. Probá también **Corregir → Ajuste** sobre un movimiento manual del artículo y usá un conteo físico de harina de 4,500 kg con motivo.

**Esperado.** El ajuste lleva el producto a 4 kg. Al anular el lote vuelven los saldos de 5 kg de harina, 5 kg de azúcar y 0 kg de producto, siempre que no haya otros movimientos sobre esos artículos. El conteo genera una salida de 0,500 kg y deja 4,500 kg de harina, con ambos movimientos visibles.

### STK-07 · Versiones, consulta y exportación

Cubre CU-STK-03, CU-STK-06 y CU-STK-10.

1. Usá **Crear nueva versión** en la receta de STK-03. Mantené el rendimiento de 4 kg y el azúcar en 1 kg. Cambiá la harina a 3 kg y publicá.
2. Marcá **Incluir versiones anteriores**. Abrí el lote anterior y prepará un borrador nuevo. Como `auditor`, revisá el lote y los movimientos del producto por código y fecha. Exportá el CSV y consultá el saldo en **Planillas mensuales**.
3. Como `stock`, desactivá un artículo auxiliar de prueba desde **Editar** y consultalo con el filtro de estado.

**Esperado.** La fórmula anterior permanece disponible para consulta y vinculada al lote histórico. Un lote nuevo usa la versión vigente. Auditor puede consultar y exportar sin botones de escritura. Un artículo inactivo conserva su historial y queda fuera de las altas que requieren artículos activos.

## Segunda devolución · Contabilidad, Compras, Ventas, Caja y Balances

Como `admin` o `contable`, usá **Contabilidad → Operaciones**. Elegí un mes pasado completo sin movimientos, llamado **M**, y un mes anterior vacío, llamado **M0**. Registrá las operaciones principales con fecha del primer día de M y medio **Transferencia**. Usá la misma fecha para cobros, pagos y anulación en esta secuencia. Separá los casos de otros meses para conservar los totales esperados. [Casos de Contabilidad, N03](src/imports/SIG_Churrinhos.pdf#page=60)

Prepará dos artículos distintos de los usados en Producción. La materia prima `QA01-COM` empieza en 0 kg. El producto `QA01-VTA` empieza con una carga inicial de 5 kg. Usá referencias distintas por caso, por ejemplo `QA01-COMPRA`, `QA01-VENTA`, `QA01-INGRESO` y `QA01-EGRESO`. El historial de stock registra el momento de confirmación aunque la operación tenga una fecha contable anterior. Para conciliar ambos, buscá por código o referencia.

En los formularios de compra y venta, elegí un artículo en kg y escribí `1,125` en Cantidad. Probá las flechas con el mouse y con el teclado. La cantidad sube a `2,125` y vuelve a `1,125` al bajar. Podés seguir escribiendo valores como `0,125` kg.

| Caso | Pasos | Resultado esperado |
| --- | --- | --- |
| CON-01 · Compra mixta · CU-CON-01, PT-CON-01 | **Nueva compra**, condición Crédito. Agregá 2 kg de materia prima e indicá ARS 5 de adicionales incluidos en un importe total de ARS 45. Agregá una línea de servicio sin artículo por ARS 15 con concepto. Pagá ARS 20 al confirmar con Tarjeta. Abrí la compra, elegí **Registrar pago**, indicá ARS 40, la fecha de M acordada para la prueba y Efectivo, y pulsá **Confirmar pago**. Desde el detalle abrí **Ver movimientos de esta operación**. | La compra de ARS 60 ingresa 2 kg al confirmarse. Antes del segundo pago, caja registra ARS 20 y queda un pendiente de ARS 40. Después, la consulta de esa compra muestra dos egresos, por ARS 20 y ARS 40, con sus respectivos medios. El filtro Efectivo devuelve solo el segundo pago y el stock se mantiene en 2 kg. |
| CON-02 · Venta con descuento y envío · CU-CON-02, CU-CON-05, PT-CON-02 | **Nueva venta**, condición Crédito, 2 kg por ARS 100 en total, descuento del 5%, envío cobrado de ARS 10 y costo interno de ARS 6. Cobrá ARS 40 al confirmar. Abrí la venta y usá **Registrar cobro** por ARS 25. | El total es ARS 105. Al confirmar el stock baja de 5 a 3 kg, se registran ingresos de ARS 10 por envío y ARS 30 por productos, más un egreso de ARS 6 por el costo de envío. El pendiente pasa de ARS 65 a ARS 40 con el segundo cobro y el stock sigue en 3 kg. |
| CON-03 · Ingreso vinculado y autónomo · CU-CON-04 | **Nuevo ingreso** de ARS 40 con categoría y concepto. En **Operación vinculada** elegí la venta de CON-02. Luego registrá un ingreso autónomo de ARS 15 en **Otros ingresos**. | El primer ingreso salda la venta con un asiento vinculado al mismo origen. El segundo crea su propia operación. El stock sigue en 3 kg. |
| CON-04 · Egreso y recurrencia · CU-CON-03 | **Nuevo egreso** único de ARS 14 en **Servicios** en M. Cargá otro egreso de ARS 12 con recurrencia semanal con fecha del primer día de un mes anterior a M0. Abrilo, pulsá **Registrar vencimiento** y confirmá el siguiente pago con fecha del vencimiento. | En M hay un egreso de ARS 14. En el otro mes, la recurrencia muestra un vencimiento a siete días. La confirmación manual registra otro egreso de ARS 12 vinculado y avanza el vencimiento semanal. |
| CON-05 · Filtros y exportación · CU-CON-06 | En **Movimientos** filtrá por M, la referencia de la venta y Transferencia. Abrí el origen de un movimiento desde su detalle y exportá CSV. Probá también filtrar por tipo y categoría. | El filtro principal devuelve tres cobros por ARS 105 en conjunto y un egreso de ARS 6. El detalle abre la venta original. El CSV incluye las cuatro filas y los metadatos de filtros. |
| CON-06 · Balance mensual y general · CU-CON-07, CU-CON-08, PT-CON-03 | En **Balances → Balances mensuales**, generá M y M0. Abrí el detalle de M, contrastalo con los movimientos y exportá la versión. En **Balance general**, guardá un patrimonio inicial de ARS 1.000 y consultá entre M0 y M. | M registra ARS 120 de ingresos, ARS 80 de egresos y ARS 40 de resultado. M0 registra cero. El balance general da ARS 1.040. |
| CON-07 · Anulación y regeneración · CU-CON-02, CU-CON-07, CU-CON-08 | Después de CON-06, abrí la venta y pulsá **Anular operación**. Completá el motivo y marcá **Los productos volvieron al inventario**. Revisá filtros de compensación y generá otra versión de M. | El stock vuelve a 5 kg. Hay compensaciones que restan ARS 105 de ingresos y ARS 6 de egresos. El balance queda desactualizado hasta regenerar. El listado sigue mostrando un solo balance del mes y la revisión anterior conserva sus totales originales. La nueva versión arroja ARS 15 de ingresos, ARS 74 de egresos y −ARS 59 de resultado. El balance general baja a ARS 941. |
| CON-08 · Integridad ante un faltante · PT-CON-02 | Entre CON-02 y CON-07, cuando quedan 3 kg, intentá una venta de contado del mismo producto en dos líneas de 1 y 3 kg. Usá una referencia inédita. | La segunda línea excede el saldo restante. La operación rechazada deja los 3 kg completos y no aparece una venta, asiento o movimiento de stock con esa referencia. |
| CON-09 · Perfiles contables · CU-CON-05, CU-CON-06 | Como `vendedor`, prepará una venta con subtotal de ARS 100 y probá descuentos de 6% y 5% en el formulario. Salí sin confirmar para preservar el balance del caso. Como `auditor`, consultá operaciones, movimientos y balances. | El límite de vendedor permite 5% y bloquea 6%. Vendedor solo registra ventas y consulta sus operaciones habilitadas. Auditor accede a las consultas sin alta, pago, anulación o generación de balances. |

## Carga histórica, paneles y reinicialización

| ID y precondiciones | Acciones y resultado esperado | Evidencia |
| --- | --- | --- |
| HIS-01 · Base inicial dedicada, operador de terminal | 1. Cargá `db:seed:showcase` dos veces con la misma fecha de referencia y semilla. 2. Abrí **Contabilidad → Balances** y revisá los tres períodos completos. 3. Abrí una compra y venta a crédito, y un lote con merma. Contrastá fecha efectiva, asientos, movimientos y saldo. Deben quedar al menos cien compras, ventas y lotes válidos, tres balances y las mismas cantidades en la segunda corrida. | Tabla de salida de ambas corridas, detalle de balance y orígenes de caja y stock. |
| PAN-01 · `admin`, base histórica sin actividad adicional para el rango | 1. En **Panel de gestión**, seleccioná **Últimos tres meses completos**. 2. Compará las barras de ingresos y egresos con **Contabilidad → Balances** y los indicadores comerciales con los listados de compras y ventas. 3. En **Indicadores** de Contabilidad, compará los saldos al corte y la composición bruta de egresos. El resultado de caja coincide con movimientos y últimas versiones vigentes del rango. El gráfico de saldo de caja excluye el patrimonio inicial. | Rango, tooltip, totales y versiones de balance seleccionadas. |
| PAN-02 · `admin`, base histórica | 1. Abrí **Stock → Indicadores** y compará el mínimo y el saldo de un artículo. Cambiá de período y verificá que el saldo actual se conserve mientras cambia la distribución de movimientos. 2. Abrí **Producción → Indicadores** y cotejá estados, cantidades y mermas con Lotes. 3. Achicá a un ancho de 390 px y seleccioná un rango sin actividad. Los gráficos muestran datos para el mismo filtro y el estado vacío es explícito. | Captura para escritorio, ancho móvil y rango vacío. |
| PAN-03 · `vendedor` y cuenta solo `PRD_LOTES_VER`, base con o sin historia | 1. Revisá el Panel general con ambas cuentas. 2. Solicitá `/api/dashboard?area=accounting&from=2026-09-01&to=2026-11-30`. Vendedor puede consultar sus indicadores de inventario y la cuenta de Lotes puede consultar producción. La consulta contable directa debe devolver 403. | Secciones visibles de cada cuenta y estado HTTP directo. |
| DB-01 · Base exclusiva `sig_churrinhos_reset_test`, operador de terminal | 1. Autorizá destino y cancelá en el primer prompt. Comprobá que los datos siguen presentes. 2. Confirmá, guardá el inventario inicial de registros y creá una operación sintética. 3. Confirmá otra vez. Verificá las seis cuentas, sus roles, el catálogo, dos lotes y el balance inicial. La segunda reinicialización elimina la operación agregada, restablece las secuencias y conserva el historial de migraciones. | URL sin credenciales, mensajes de salida y comparación del estado inicial. |

## Reportes PDF

1. En **Stock → Indicadores**, seleccioná un período, cambiá la unidad si hay varias y elegí **Exportar PDF → Guardar como PDF**. Contrastá el período, los gráficos y las tablas de valores con el panel.
2. Filtrá un catálogo de Stock y exportalo. Comprobá que el PDF cite el filtro, incluya todas las filas coincidentes y omita la columna de acciones.
3. Como auditor, aplicá un filtro que devuelva más de 50 eventos. Exportá desde la segunda página de la grilla y cotejá el PDF con el CSV del mismo filtro. Verificá que estén todos los eventos y que se repita el encabezado de la tabla en las páginas siguientes.
4. Exportá el detalle mensual de CON-06. Contrastá el mes, la versión, los totales y los movimientos con el detalle en pantalla.

## Demostración de la candidata

Usá una base demo nueva para este recorrido. La prueba crea operaciones, clientes y lotes. Partí de 40 kg de `MP-DEMO` y 94 u de `PT-DEMO`. Verificá las ocho migraciones con `npm exec -- prisma migrate status`. Para la suite completa definí conjuntamente las cinco variables de pruebas del apartado de automatización y ejecutá `npm test`. La configuración de Vitest desactiva el paralelismo entre archivos si está definida `SIG_TEST_DATABASE_URL`. Reservá otra base, también con migraciones y seed demo, para el navegador.

Compilá con `npm run build`. Con `DATABASE_URL` y SMTP de la demo de navegador, iniciá en la primera terminal lo siguiente.

```bash
API_HOST=127.0.0.1 PORT=58993 APP_URL=http://127.0.0.1:58993 npm start
```

En otra terminal GNU/Linux, ejecutá [la aceptación automatizada](scripts/aceptacion.mjs). El directorio temporal evita cambiar dependencias del proyecto. Con Playwright y Chromium instalados se puede omitir el paquete portátil y su variable.

```bash
qa_dir="$(mktemp -d)"
npm install --prefix "$qa_dir" playwright@1.66.1 @sparticuz/chromium@158.0.1
NODE_PATH="$qa_dir/node_modules" SIG_PORTABLE_CHROMIUM=1 SIG_BROWSER_URL=http://127.0.0.1:58993 node_modules/.bin/tsx scripts/aceptacion.mjs
```

La prueba cambia entre Vendedor, Administrador y Producción. Controlá los mensajes de venta, corrección, compra, lote, panel, variables y reposición. Para repetir los casos a mano usá datos independientes. La [matriz de evidencia](docs/aceptacion.md) registra qué partes se ejecutaron.

### Segunda evolución operativa

Con la aplicación de prueba anterior, `APP_URL` apuntando al mismo origen y un Mailpit exclusivo de pruebas, ejecutá el [segundo recorrido](scripts/aceptacion-a02.mjs). Ajustá la URL de Mailpit al puerto web asociado al SMTP de esa instancia. Para guardar capturas indicá un directorio existente en `SIG_SCREEN_DIR`. Con `npm start` el recorrido exige la misma respuesta para cuentas existentes y ausentes. Para verificar los avisos específicos, iniciá la aplicación de prueba con `npm run dev` y servicios locales. En la terminal del navegador agregá `SIG_TEST_RECOVERY_HINTS=1` al comando siguiente. La prueba comprueba las dos acciones de un correo inexistente, el autocompletado y la ausencia de envíos a esa dirección en Mailpit.

```bash
NODE_PATH="$qa_dir/node_modules" SIG_PORTABLE_CHROMIUM=1 SIG_BROWSER_URL=http://127.0.0.1:58993 \
SIG_TEST_MAILPIT_URL=http://127.0.0.1:58025 node_modules/.bin/tsx scripts/aceptacion-a02.mjs
```

Comprobá la persistencia de filtros al pasar de Panel a Stock, la limpieza y el ancho móvil. El recorrido crea un usuario por invitación, acepta el enlace, recupera la cuenta y valida su acceso. Como administrador le asigna una clave temporal y abre las diferencias de su evento por correlación. Luego prueba el cambio forzoso y el ingreso con la clave definitiva. Los datos, alcances y pruebas de servidor figuran en la [matriz RF-A02](docs/segunda-evolucion.md).

### Seguridad, inventario y producción

| Caso | Preparación y acciones | Resultado esperado |
| --- | --- | --- |
| I · Variables | Como admin, fijá 10 % global de merma y 15 % en una receta. Exportá A. Subí el global a 20 %, quitá la excepción y guardá. Importá A, revisá la diferencia y aplicá. Repetí con versión incorrecta, receta inexistente y una clave de rol. | Vuelven 10 y 15 con su procedencia. El evento identifica actor, cambio y revisión. Los archivos inválidos se rechazan completos. Probá también herencia con excepción cero. |
| J · Accesos | Otorgá a stock solo `VAR_VER` y `VAR_EDITAR` como permisos nuevos. Activá aprobación, intentá importar y administrar Seguridad. Quitá edición y repetí. Restaurá con admin. | La modificación crítica pide una confirmación. Importación y gestión de Seguridad devuelven 403. Solo lectura no guarda. Producción puede iniciar directamente al desactivar aprobación. |
| B · Existencias | Prepará tres productos activos con mínimo 5 y saldos 0, 5 y 6. Verificá panel y selector de ventas. Quitá el mínimo de uno. | Coberturas 0 %, 100 % y 120 %. Agotado visible y bloqueado, aviso amarillo seleccionable en 5 y normal en 6. Sin mínimo no se calcula porcentaje. |
| E · Pérdida | En Lotes elegí chocolate, plan 100 u con 10 kg. Iniciá y declarale al insumo una pérdida de 2 kg. Cerrá. Repetí y pulsá **Reponer**. | Primera estimación 80 u, salida 8 útiles + 2 perdidos. Segunda 100 u, salida 10 + 2. Una edición manual persiste al reponer. **Usar estimación** la restablece. El costo de producto permanece estable. Activá **Solo con merma**, filtrá por 2 kg y ARS 400, y verificá que ambos lotes aparezcan y se oculten al probar ARS 401. |
| F · Límites | Con tolerancia 5 % y plan 100, declarale al producto pérdidas de 5 y 6 en tandas distintas. Probá resultado 103 y un lote fallido con consumo. | Solo 6 se marca extraordinaria. El resultado 103 ingresa completo. Con cero queda la salida de insumos sin ingreso. No se exige motivo por la marca. |
| G · Repetición | Desde la demo recién sembrada repetí chocolate, cuyo resultado fue 94. Retirá insumo antes de iniciar. Reponelo, iniciá, recargá, abrí **Ver lote** y enviá dos cierres. Probá cancelar otra tanda con 1 kg perdido. | Propone 100, sin copiar merma. Revalida saldo al iniciar y cerrar. Solo un cierre se confirma. La cancelación descuenta solo 1 kg. |
| K · Arranque | En una base de prueba recién creada migrá, ejecutá dos veces el seed demo y abrí las tres cuentas de la prueba de navegador. | Seis cuentas, dos lotes, cuatro operaciones, un cliente y chocolate disponible. Cada módulo respeta el perfil. |

### Contabilidad, clientes y panel

| Caso | Preparación y acciones | Resultado esperado |
| --- | --- | --- |
| C · Cliente | Como vendedor, cargá una venta, cancelá el alta de cliente y luego completala. Buscá por correo, código y documento con separadores. Vendé, inactivá con admin y consultá el historial. Intentá el alta como auditor. | El formulario preserva los renglones. El inactivo permanece en el historial y sale del selector. API de alta denegada al auditor. |
| D · Búsqueda | Buscá `azucar` en compras y `churr` en ventas. Probá flechas, Enter, Escape, Tab y limpiar. En una lista de más de 20 registros cambiá de página. Demorá la primera respuesta. | Resultados estables y sin duplicados. Escape y Tab no seleccionan. La última consulta prevalece. |
| H · Corrección | Con 10 u vendé 5 por ARS 50 al contado. Corregí a 3 con motivo. Intentá reasignar el cliente por esa misma ruta, repetir revisión y corregir como vendedor. Anulá con devolución. | Se reintegran 2 u, stock 7, caja neta 30 y panel −20. API rechaza cambiar cliente, duplicar revisión o actuar sin permiso. Al anular, stock 10 y caja neta 0. El fallo intermedio se inyecta exclusivamente en la prueba HTTP y de servicio. |
| A · Distribución | En fecha sin actividad, registrá ventas por 60, 20, 10, 6 y 4 para cinco productos diferentes y anulá otra por 500. Elegí esa fecha con umbral 10 %. Bajá el límite de 10 a 3. | ARS 60, 20, 10 y Otros 10 pasan a 60, 20 y Otros 20. Total 100. Probá cantidad por unidad y período vacío. |
| RF-08 · Venta | Elegí chocolate a 1000 por unidad. Con 3 debe sugerir 3000. Editá a 2750 y cambiá a 4. Restaurá, volvé a 3 y confirmá 2750. Vendé otras 3 por 100. Modificá después el catálogo. | Conserva 2750 hasta restaurar a 4000. Dos ventas, salidas de 3 u cada una, ingresos 2750 y 100. El unitario 33,33 no cambia los 100. Los importes históricos se mantienen. |
| RF-08 · Compra | Elegí azúcar de cobertura a 200/kg y 2,5 kg. Corregí 500 a 480 al contado. Probá reemplazar el ítem por otro sin precio. | Entrada 2,5 kg, egreso 480 y unitario 192. El precio anterior se descarta. La ausencia se distingue de cero y permite importe manual. |

## Diferencias conocidas y registro de resultados

- **T03 · Precisión de importes.** Prepará una línea de 1,005 kg a ARS 1,00 por kg. El importe esperado con la regla contable es ARS 1,01. Con un costo de referencia de ARS 1,00, la sugerencia y la operación deben mostrar ARS 1,01.
- **T04 · Planilla de regalos.** En un producto auxiliar con 10 kg, registrá una salida de 2 kg con motivo `Regalo` y anulala durante el mismo mes. El saldo debe volver a 10 kg. Se registró que **Regalado** sigue en 2 kg. Falta acordar cómo debe exponer la planilla las reversas.
- **T05 · Insumos indivisibles.** Si la base tiene una unidad sin decimales, creá una receta de 1000 kg con una unidad de insumo y previsualizá 1000,001 kg. El techo matemático del cálculo exacto es 2. Verificá que tanto 999,999 como 1000 kg requieran un envase y que 1000,001 requiera dos.
- **Alcance parcial.** El backlog identifica las diferencias con el PDF sobre conversión de unidades, trazabilidad y ciclo de lotes. La prueba manual de pantallas no acredita rendimiento en el ambiente objetivo ni recuperación desde copias de seguridad. [TODO.md](TODO.md)

Anotá el commit probado, fecha, navegador, cuenta, identificador de corrida y resultado de cada caso. Adjuntá el ID de lote, operación o movimiento, o una captura del resultado cuando ayude a reproducirlo. Guardá las evidencias sin tokens de correo, cookies ni contraseñas.

| Caso | Resultado observado | Estado | Evidencia o incidencia |
| --- | --- | --- | --- |
| STK-03 | | Aprobado / Falló / Bloqueado / Pendiente | |

### Navegación entre listados y detalles

Con la demo local poblada, el administrador de prueba y las dependencias temporales de Playwright indicadas arriba, ejecutá el recorrido sin guardar formularios.

```bash
NODE_PATH="$qa_dir/node_modules" SIG_PORTABLE_CHROMIUM=1 SIG_BROWSER_URL=http://127.0.0.1:8443 node_modules/.bin/tsx scripts/navegacion-paneles.mjs
```

El recorrido necesita lotes, recetas, artículos, operaciones, movimientos, balances, roles editables y ventas del primer cliente. Comprueba el foco al abrir y volver. En lotes comprueba además la selección repetida y el ancho de pantalla a 390 y 1440 px. Para guardar capturas de la demo, indicá un directorio en `SIG_SCREEN_DIR`.
