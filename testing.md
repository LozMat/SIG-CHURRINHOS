# Pruebas manuales de SIG-Churrinhos

Guía para verificar Seguridad, Stock, Producción y Contabilidad en una instalación de demostración. Los resultados de cada caso son esperados. Registrá el resultado observado al ejecutar el recorrido. Las referencias `PT-*` corresponden al [plan mínimo del PDF local, p. 55](src/imports/SIG_Churrinhos.pdf#page=55).

## Preparar el entorno

Usá Node.js 22 LTS desde 22.12, una base PostgreSQL exclusiva de pruebas y Mailpit para capturar correos. Para una instalación de prueba nueva, copiá `.env.example` a `.env` si el archivo todavía no existe. Verificá que apunte a la base y al servicio SMTP de prueba antes de migrar o cargar datos. [Arranque y configuración](README.md#ejecutar-en-desarrollo)

```bash
docker compose up -d
npm ci
npm run db:migrate
npm run db:seed:demo
npm run dev
```

Abrí la [aplicación](http://localhost:8443) y [Mailpit](http://localhost:58025). [La comprobación de salud de la API](http://localhost:3001/api/health) debe devolver `{"status":"ok"}`. La carga demo crea las cuentas y datos de muestra. En una base reutilizada conserva las contraseñas y roles que ya existen.

Elegí un identificador corto para cada corrida, por ejemplo `QA01`. Reemplazalo al repetir las pruebas para que códigos, referencias y correos sean únicos. Usá perfiles de navegador separados para mantener sesiones simultáneas. Confirmá las fechas según el día operativo de Córdoba.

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

## Seguridad

Probá las operaciones que cambian credenciales, permisos o política con una cuenta sintética, por ejemplo `qa01` y `qa01@example.test`. Mailpit debe capturar los mensajes de esa dirección. [Casos de uso de Seguridad, N01](src/imports/SIG_Churrinhos.pdf#page=26)

| Caso | Pasos | Resultado esperado |
| --- | --- | --- |
| SEG-01 · Inicio y cierre · CU-SEG-01, CU-SEG-02, PT-SEG-01 | Entrá con `stock`, recargá, pulsá **Salir** y recargá otra vez. Repetí el inicio con el correo de `auditor`. | El usuario autenticado conserva la sesión al recargar y ve los módulos de su rol. Después de salir vuelve al login. La auditoría conserva los accesos y cierres. |
| SEG-02 · Alta y verificación | Desde el login elegí **Crear cuenta**, completá los datos sintéticos y usá una contraseña de al menos 12 caracteres con letras y números. Intentá entrar antes de verificar. Abrí el mensaje en Mailpit, confirmá **Verificar correo** en la app y volvé a abrir el enlace. | El login previo a la verificación es rechazado. El enlace funciona una vez. Después de verificar, la cuenta puede iniciar sesión y ve el panel común sin los módulos protegidos hasta recibir permisos. |
| SEG-03 · Bloqueo · PT-SEG-02 | Consultá en **Seguridad → Sesiones y política** el límite vigente. Intentá ingresar a la cuenta de prueba con clave incorrecta hasta alcanzarlo. Probá con la clave correcta durante el bloqueo y luego del tiempo configurado o de un desbloqueo administrativo. | La cuenta se bloquea para ambos intentos durante el período configurado. Después del desbloqueo, la clave correcta vuelve a funcionar. El rechazo y el bloqueo figuran en auditoría. |
| SEG-04 · Recuperación y cambio de contraseña · CU-SEG-05 | Con la cuenta de prueba abierta en otro perfil de navegador, pedí un enlace desde **Olvidé mi contraseña**. Abrí el mensaje de Mailpit, guardá una clave nueva, repetí el enlace y probá la clave anterior. Luego comprobá y cambiá la clave desde **Mi cuenta**. | El enlace ya usado es rechazado. La clave anterior deja de funcionar y la sesión anterior vence al recargar. El cambio desde Mi cuenta requiere la clave actual y vuelve al login con la clave nueva. |
| SEG-05 · Roles y permisos · CU-SEG-04, PT-SEG-03 | Como `admin`, creá un rol de prueba en **Roles y permisos** que incluya a Responsable de Stock. Asignalo a la cuenta sintética en **Acceso por usuario**. Refrescá esa sesión. Quitá el rol y repetí la consulta. | Acceso efectivo muestra los permisos heredados. Stock aparece con el rol y desaparece después de retirarlo, si la cuenta no tiene otras asignaciones aplicables. |
| SEG-06 · Administración de usuarios · CU-SEG-03 | Como `admin`, usá **Usuarios → Invitar usuario** con otra cuenta de prueba. Completá la invitación en Mailpit. Editá su nombre, desactivala con motivo y probá que no pueda entrar. Reactivala y probá **Restablecer contraseña**. | Los cambios y motivos aparecen en auditoría. Durante la desactivación se rechaza el login. El restablecimiento envía un enlace nuevo y revoca la clave y sesiones anteriores. |
| SEG-07 · Sesiones y política | Anotá la política inicial. En la base de prueba configurá 3 intentos fallidos, 1 minuto de bloqueo y sesiones de 1 hora. Guardá la política, repetí SEG-03 y consultá el vencimiento de una sesión nueva. Revocá esa sesión con **Cerrar sesión** en la vista administrativa y restaurá la política anotada. | La sesión nueva tiene la duración configurada. La sesión revocada figura cerrada y exige login al recargar en el otro perfil. El cambio de política y la revocación quedan auditados. |
| SEG-08 · Auditoría y control del servidor · CU-SEG-06, PT-SEG-03 | Como `vendedor`, comprobá que Seguridad no figure en el menú y abrí `http://localhost:8443/api/security/audit` en ese mismo perfil. Luego, como `auditor`, filtrá la bitácora por acción o usuario y exportá el CSV. | La consulta directa de vendedor devuelve HTTP 403. Auditor puede consultar sesiones, filtrar y exportar su bitácora, sin acceder a los controles de edición. El CSV corresponde al filtro aplicado. |

## Stock y Producción

### Datos de prueba

Como `admin` o `stock`, creá en **Stock → Materias primas** los artículos `QA01-HAR` (Harina de prueba) y `QA01-AZU` (Azúcar de prueba), ambos en kg, con stock mínimo 1 kg. En **Stock → Productos**, creá `QA01-PRO` (Churrinhos de prueba), unidad kg, presentación Bolsa, sabor Prueba, peso unitario de 0,250 kg y stock mínimo 1 kg. Usá costo de referencia 0 para estos artículos. [Stock y Producción, N02](src/imports/SIG_Churrinhos.pdf#page=33)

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
4. En **Cargar consumos y finalizar**, registrá 3,750 kg aptos y 0,250 kg de producto descartado con causa. Informá 2 kg de consumo real total de harina, de los cuales 0,250 kg son merma, con motivo. Informá 1 kg de azúcar sin merma. Pulsá **Confirmar cierre**.

**Esperado.** El primer intento deja el lote rechazado por faltante. El segundo permite iniciar y cerrar. Tras finalizar, quedan 3 kg de harina, 4 kg de azúcar y 3,750 kg de producto. En el lote se ven salidas de harina de 1,750 kg de consumo útil y 0,250 kg de merma, salida de azúcar de 1 kg e ingreso de producto de 3,750 kg. La merma de producto queda en el lote como descarte.

### STK-04 · Cierre rechazado sin efectos parciales

Cubre PT-STK-04. Ejecutalo después de STK-03 y antes de anular su lote.

1. Con `produccion`, iniciá otro lote de 4 kg con la misma receta. Dejá abierto el formulario de cierre con la disponibilidad calculada.
2. En otro navegador, usá `stock` para registrar una salida manual de los 4 kg restantes de azúcar y anotá el número de ese movimiento.
3. En la primera sesión, intentá confirmar el cierre con 2 kg de harina y 1 kg de azúcar. Revisá el detalle y el historial de stock.
4. Para continuar con los demás casos, anulá solo la salida manual de azúcar con **Corregir → Anular movimiento**.

**Esperado.** El lote sigue sin finalizar. La harina permanece en 3 kg, el azúcar queda en 0 hasta revertir la salida manual y el producto sigue en 3,750 kg. El segundo lote carece de movimientos de cierre. Si la vista actualiza el faltante y evita enviar la solicitud, registrá la validación de pantalla como aprobada y la comprobación del rollback en servidor como pendiente. [Pendiente de integración](TODO.md#línea-base-y-defectos-reproducidos)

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

## Contabilidad

Como `admin` o `contable`, usá **Contabilidad → Operaciones**. Elegí un mes pasado completo sin movimientos, llamado **M**, y un mes anterior vacío, llamado **M0**. Registrá las operaciones principales con fecha del primer día de M y medio **Transferencia**. Usá la misma fecha para cobros, pagos y anulación en esta secuencia. Separá los casos de otros meses para conservar los totales esperados. [Casos de Contabilidad, N03](src/imports/SIG_Churrinhos.pdf#page=43)

Prepará dos artículos distintos de los usados en Producción. La materia prima `QA01-COM` empieza en 0 kg. El producto `QA01-VTA` empieza con una carga inicial de 5 kg. Usá referencias distintas por caso, por ejemplo `QA01-COMPRA`, `QA01-VENTA`, `QA01-INGRESO` y `QA01-EGRESO`. El historial de stock registra el momento de confirmación aunque la operación tenga una fecha contable anterior. Para conciliar ambos, buscá por código o referencia.

| Caso | Pasos | Resultado esperado |
| --- | --- | --- |
| CON-01 · Compra mixta · CU-CON-01, PT-CON-01 | **Nueva compra**, condición Crédito. Agregá 2 kg de materia prima a ARS 20 por kg, ARS 5 de adicionales y otra línea de servicio sin artículo, 1 × ARS 15 con concepto. Pagá ARS 20 al confirmar. Abrí la compra y usá **Registrar pago** por ARS 40. | Total ARS 60. La confirmación ingresa 2 kg y registra ARS 20 de egreso con saldo pendiente de ARS 40. El pago posterior salda la compra y agrega ARS 40 de egreso, con el stock en 2 kg. |
| CON-02 · Venta con descuento y envío · CU-CON-02, CU-CON-05, PT-CON-02 | **Nueva venta**, condición Crédito, 2 kg a ARS 50 por kg, descuento del 5%, envío cobrado de ARS 10 y costo interno de ARS 6. Cobrá ARS 40 al confirmar. Abrí la venta y usá **Registrar cobro** por ARS 25. | El total es ARS 105. Al confirmar el stock baja de 5 a 3 kg, se registra un ingreso de ARS 40 y un egreso separado de ARS 6 por envío. El pendiente pasa de ARS 65 a ARS 40 con el segundo cobro y el stock sigue en 3 kg. |
| CON-03 · Ingreso vinculado y autónomo · CU-CON-04 | **Nuevo ingreso** de ARS 40 con categoría y concepto. En **Operación vinculada** elegí la venta de CON-02. Luego registrá un ingreso autónomo de ARS 15 en **Otros ingresos**. | El primer ingreso salda la venta con un asiento vinculado al mismo origen. El segundo crea su propia operación. El stock sigue en 3 kg. |
| CON-04 · Egreso y recurrencia · CU-CON-03 | **Nuevo egreso** único de ARS 14 en **Servicios** en M. Cargá otro egreso de ARS 12 con recurrencia semanal con fecha del primer día de un mes anterior a M0. Abrilo, pulsá **Registrar vencimiento** y confirmá el siguiente pago con fecha del vencimiento. | En M hay un egreso de ARS 14. En el otro mes, la recurrencia muestra un vencimiento a siete días. La confirmación manual registra otro egreso de ARS 12 vinculado y avanza el vencimiento semanal. |
| CON-05 · Filtros y exportación · CU-CON-06 | En **Movimientos** filtrá por M, la referencia de la venta y Transferencia. Abrí el origen de un movimiento desde su detalle y exportá CSV. Probá también filtrar por tipo y categoría. | El filtro principal devuelve tres cobros por ARS 105 en conjunto y un egreso de ARS 6. El detalle abre la venta original. El CSV incluye las cuatro filas y los metadatos de filtros. |
| CON-06 · Balance mensual y general · CU-CON-07, CU-CON-08, PT-CON-03 | En **Balances → Balances mensuales**, generá M y M0. Abrí el detalle de M, contrastalo con los movimientos y exportá la versión. En **Balance general**, guardá un patrimonio inicial de ARS 1.000 y consultá entre M0 y M. | M registra ARS 120 de ingresos, ARS 80 de egresos y ARS 40 de resultado. M0 registra cero. El balance general da ARS 1.040. |
| CON-07 · Anulación y regeneración · CU-CON-02, CU-CON-07, CU-CON-08 | Después de CON-06, abrí la venta y pulsá **Anular operación**. Completá el motivo y marcá **Los productos volvieron al inventario**. Revisá filtros de compensación y generá otra versión de M. | El stock vuelve a 5 kg. Hay compensaciones que restan ARS 105 de ingresos y ARS 6 de egresos. La primera versión queda desactualizada hasta regenerar y luego figura como histórica con sus totales originales. La nueva versión arroja ARS 15 de ingresos, ARS 74 de egresos y −ARS 59 de resultado. El balance general baja a ARS 941. |
| CON-08 · Integridad ante un faltante · PT-CON-02 | Entre CON-02 y CON-07, cuando quedan 3 kg, intentá una venta de contado del mismo producto en dos líneas de 1 y 3 kg. Usá una referencia inédita. | La segunda línea excede el saldo restante. La operación rechazada deja los 3 kg completos y no aparece una venta, asiento o movimiento de stock con esa referencia. |
| CON-09 · Perfiles contables · CU-CON-05, CU-CON-06 | Como `vendedor`, prepará una venta con subtotal de ARS 100 y probá descuentos de 6% y 5% en el formulario. Salí sin confirmar para preservar el balance del caso. Como `auditor`, consultá operaciones, movimientos y balances. | El límite de vendedor permite 5% y bloquea 6%. Vendedor solo registra ventas y consulta sus operaciones habilitadas. Auditor accede a las consultas sin alta, pago, anulación o generación de balances. |

## Panel, diferencias conocidas y registro de resultados

- **Panel de gestión.** Como `admin`, seleccioná M y contrastá ingresos, egresos y resultado con el período de Contabilidad. Verificá alertas de inventario y lotes recientes. Repetí como `vendedor` y comprobá que las consultas y secciones respeten sus permisos.
- **T02 · Permiso aislado.** Asigná solo `PRD_LOTES_VER` a una cuenta sintética sin roles. Se espera que pueda consultar lotes en solo lectura. El defecto registrado muestra el módulo Producción sin la pestaña Lotes. Auditor demo tiene también trazabilidad y sirve como control de lectura.
- **T03 · Precisión de importes.** Prepará una línea de 1,005 kg a ARS 1,00 por kg. El importe esperado con la regla contable es ARS 1,01. Se registró que la vista previa muestra ARS 1,00 en este caso.
- **T04 · Planilla de regalos.** En un producto auxiliar con 10 kg, registrá una salida de 2 kg con motivo `Regalo` y anulala durante el mismo mes. El saldo debe volver a 10 kg. Se registró que **Regalado** sigue en 2 kg. Falta acordar cómo debe exponer la planilla las reversas.
- **T05 · Insumos indivisibles.** Si la base tiene una unidad sin decimales, creá una receta de 1000 kg con una unidad de insumo y previsualizá 1000,001 kg. El techo matemático del cálculo exacto es 2. El comportamiento registrado muestra 1 porque redondea antes de aplicar el techo. La regla operativa está pendiente de acuerdo.
- **Alcance parcial.** El backlog identifica las diferencias con el PDF sobre conversión de unidades, trazabilidad y ciclo de lotes. La prueba manual de pantallas no acredita rendimiento en el ambiente objetivo ni recuperación desde copias de seguridad. [TODO.md](TODO.md)

Anotá el commit probado, fecha, navegador, cuenta, identificador de corrida y resultado de cada caso. Adjuntá el ID de lote, operación o movimiento, o una captura del resultado cuando ayude a reproducirlo. Guardá las evidencias sin tokens de correo, cookies ni contraseñas.

| Caso | Resultado observado | Estado | Evidencia o incidencia |
| --- | --- | --- | --- |
| STK-03 | | Aprobado / Falló / Bloqueado / Pendiente | |
