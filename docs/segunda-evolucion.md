# Segunda evolución operativa · RF-A02

Verificación local del 21 de diciembre de 2026 sobre Node 22, PostgreSQL 17, Podman, Mailpit y Chromium. Las pruebas de escritura utilizaron bases aisladas con datos sintéticos. [Captura de indicadores](evidencia-a02/indicadores.png) y [cambios de una cuenta](evidencia-a02/auditoria.png).

## Decisiones y operación

- **RF-A02-01 y 02.** El servidor consulta el correo normalizado una sola vez. En el acceso público responde igual para todas las direcciones de formato válido. En desarrollo privado con servicios locales, solo un [correo inexistente](evidencia-a02/correo-no-registrado.png) ofrece registrarse o corregir la dirección. El servidor decide qué información devolver según [D09](../DECISIONS.md#d09--recuperación-auditoría-y-entorno-de-desarrollo). Recuperación requiere correo verificado y cuenta no inactiva. Una cuenta bloqueada puede recuperar el acceso. El límite de correo es compartido por IP, 12 solicitudes en 15 minutos, con 60 segundos entre emisiones del mismo propósito por usuario. El enlace personal dura 30 minutos, es de un uso y reemplaza al anterior. El login conserva registro y recuperación. Los enlaces de activación, invitación y verificación siguen teniendo propósitos propios.
- **RF-A02-04.** En Seguridad → Usuarios, un administrador con gestión de usuarios y roles puede establecer una contraseña temporal en otra cuenta habilitada y verificada, dentro de su alcance de permisos. Elegí **Cambiar contraseña manualmente** y buscá la cuenta por nombre, usuario o correo. Si cambiás de destinatario se vacían los campos de contraseña. Hay que repetirla y confirmar. Se revocan sesiones y enlaces. La API exige la renovación antes de dar acceso a módulos. El usuario puede recuperar por correo o cambiar su propia contraseña desde Mi cuenta. Las altas pendientes reciben activación sin cambiar la clave de autorregistro.
- **RF-A02-05.** Los instantes se conservan en UTC y se presentan en Hora de Rosario, `America/Argentina/Buenos_Aires`. Los intervalos incluyen la medianoche inicial y excluyen la medianoche posterior al último día. Una fecha civil contable se conserva como fecha. El salto de día de las 03:00 UTC se probó contra el calendario de Rosario y con el navegador en Asia/Tokyo.
- **RF-A02-06.** El panel general y las pestañas Indicadores de Stock, Producción y Contabilidad comparten la selección dentro de la sesión. Cada consulta envía únicamente los criterios aplicables y el servidor vuelve a validarlos. Limpiar vuelve al mes corriente. Se usan tipo y presentación del catálogo para clasificar artículos. El modelo carece de una categoría de producto separada. El stock muestra existencias actuales y movimientos del período. Los lotes corresponden al producto obtenido y la fecha prevista. Los comprobantes filtrados por artículo se incluyen completos, con ventas netas sin envío en la participación. La caja aplica los mismos criterios a los movimientos del período y al acumulado anterior. Las anulaciones se identifican aparte. Un cobro posterior aparece en su propia fecha.
- **RF-A02-07 a 09.** Se eligió Adminer por su contenedor independiente, acceso con el rol PostgreSQL existente y ausencia de otro almacén de cuentas. El diagnóstico encontró PostgreSQL y Mailpit detenidos con salida 0 y puertos libres. La interfaz de Mailpit respondió al arrancar el contenedor original. El arranque anterior de la aplicación no iniciaba servicios y el script de infraestructura usaba puertos de ejemplo. No hay evidencia para atribuir la parada original a un proceso específico. El nuevo inicio verifica HTTP, PostgreSQL con `SELECT 1` y SMTP. [Acceso y configuración](../README.md#ejecutar-en-desarrollo).

## RF-A02-03 · Cómo investigar un evento

En Seguridad → Auditoría, filtrá por usuario, módulo, acción, resultado, entidad, identificador del registro, evento, correlación, texto o fechas. La respuesta HTTP incluye `X-Correlation-ID`. Copialo en Correlación para recuperar los efectos de una solicitud. En el detalle de indicadores, la tabla y el PDF muestran panel, período y filtros. Para variables se muestra el cambio del valor anterior al nuevo. El CSV conserva el detalle original. Abrí **Cambios vinculados** para comparar valores. El límite superior de ID estabiliza las páginas y las exportaciones frente a nuevos eventos, incluidas las lecturas de la propia bitácora.

Cada evento guarda ID, instante, responsable conocido, IP, módulo, acción, entidad, ID cuando existe, resultado, detalle y UUID de correlación. El servidor genera ese UUID y lo vincula a la transacción con `set_config` local. [Treinta disparadores](../prisma/migrations/20261221000200_auditoria/migration.sql) registran columnas permitidas de las filas afectadas. Las escrituras y su evento exitoso se confirman juntos. El [manejador de errores](../src/server/security/audit.ts) conserva el rechazo después de revertir los cambios, salvo si ya hay un rechazo o error confirmado. El historial anterior a la migración recibe identificadores únicos y carece de diferencias retrospectivas.

### Matriz de cobertura

**A** es [audit-coverage.integration.test.ts](../src/server/security/audit-coverage.integration.test.ts). **N** es [aceptacion-a02.mjs](../scripts/aceptacion-a02.mjs). Los demás nombres abreviados corresponden a pruebas bajo [src/server](../src/server). «Observado» indica que se ejecutó la operación y se comprobó su evento en PostgreSQL. «Aserción» indica una comprobación automática del evento o cambio indicado.

| Operación | Evento esperado | Información distintiva | Prueba | Resultado |
| --- | --- | --- | --- | --- |
| Acceso, fallo y salida | LOGIN, LOGOUT | Sesión o cuenta, resultado e intentos | A, audit-http | Aserción de fallo único, accesos y salidas observados |
| Alta y activación | REGISTRAR_USUARIO, VERIFICAR_EMAIL, REENVIAR_VERIFICACION | Cuenta y estado de verificación | account-mail | Observados, enlace anterior rechazado |
| Invitación y aceptación | INVITAR_USUARIO, REENVIAR_INVITACION, ACEPTAR_INVITACION | Administrador, cuenta, finalidad y consumo | account-mail, N | Observados, entrega en Mailpit |
| Recuperación | SOLICITAR_RESTABLECIMIENTO, RESTABLECER_PASSWORD, LIMITE_SOLICITUDES | Resultado, cuenta cuando corresponde, sin enlace | recovery, A, N | Aserción, vencido, usado e inválido rechazados |
| Contraseña propia y por administración | CAMBIAR_PASSWORD, RESTABLECER_PASSWORD_ADMIN, CONFIRMAR_RESTABLECIMIENTO_ADMIN, ASIGNAR_CLAVE_TEMPORAL | Autor, destino, revocaciones y marca temporal | temporary, account-mail, N | Aserción de renovación obligatoria y evento único |
| Edición, baja y reactivación | ACTUALIZAR_USUARIO, DESACTIVAR_USUARIO, ACTIVAR_USUARIO | Cambios de identidad, motivo y estado | user-management | Observados |
| Roles y composición | CREAR_ROL, ACTUALIZAR_ROL, ELIMINAR_ROL | Rol y relaciones de permisos | A, legacy-role-repair | Aserción de altas, edición y baja |
| Otorgar y revocar acceso | ASIGNAR_ROL_USUARIO, QUITAR_ROL_USUARIO, ASIGNAR_PERMISO_DIRECTO, QUITAR_PERMISO_DIRECTO | Destinatario y asignaciones | user-access-editor, access-revocation | Observados |
| Sesiones y reglas de acceso | CONSULTAR_SESIONES, REVOCAR_SESION, ACTUALIZAR_POLITICA | Sesión, vigencia y parámetros | A | Aserción, sesión revocada devuelve 401 |
| Venta y corrección | REGISTRAR_VENTA, CORREGIR_VENTA | Cabecera, renglones, revisión, stock y caja | A, correction, aceptación original | Aserción de venta por 50 y stock de 10 a 5, corrección observada |
| Compra, pagos y anulaciones | REGISTRAR_COMPRA, REGISTRAR_PAGO_COBRO, ANULAR_OPERACION | Origen, importes y compensaciones | A, purchase-payments, correction | Aserción de compra y reversión, pagos observados |
| Caja, gastos recurrentes y patrimonio | REGISTRAR_INGRESO, REGISTRAR_EGRESO, CONFIRMAR_EGRESO_RECURRENTE, CONFIGURAR_PATRIMONIO | Importe, categoría, origen y patrimonio | A, accounting-issues | Aserción de ingreso y patrimonio, egresos observados |
| Cierres y consultas contables | GENERAR_BALANCE, CONSULTAR_BALANCE, CONSULTAR_BALANCES, CONSULTAR_BALANCE_GENERAL, CONSULTAR_RESUMEN, CONSULTAR_INDICADORES | Mes, versión, rango o selección aplicable | dashboard, accounting-issues | Observados |
| Materias primas y productos | ALTA_ARTICULO, MODIFICAR_ARTICULO | Tipo, unidad, mínimos, costo o precio y estado | A, trade, yield | Aserción de alta, edición observada |
| Movimientos y ajustes | REGISTRAR_MOVIMIENTO, AJUSTAR_MOVIMIENTO, ANULAR_MOVIMIENTO | Cantidades, saldos, vínculo al original | A | Aserción de las tres operaciones |
| Receta | VERSIONAR_RECETA | Producto, versión, rendimiento y componentes | yield | Observado |
| Plan, validación y aprobación | ALTA_LOTE, MODIFICAR_LOTE, VALIDAR_LOTE, APROBAR_LOTE, INICIAR_LOTE | Lote, receta, estado y aprobador | yield | Aserción de transiciones |
| Merma y cierre concurrente | INFORMAR_MERMA, FINALIZAR_LOTE | Consumo real 10, merma 2, estado y movimientos | yield | Aserción, un cierre y un rechazo sin cambios |
| Rectificación y compensación | RECTIFICAR_LOTE, AJUSTAR_LOTE, ANULAR_LOTE | Revisión, origen y movimientos relacionados | yield | Ajuste con aserción, demás eventos observados |
| Clientes y reasignación | ALTA_CLIENTE, EDITAR_CLIENTE, INACTIVAR_CLIENTE, SOLICITAR_REASIGNACION, APROBAR_REASIGNACION, REASIGNAR_CLIENTE | Cuenta comercial, datos privados modificados y relación a venta | A, trade | Aserción de contacto oculto, demás eventos observados |
| Variables, importación y exportación | VAR_EDITAR, VAR_IMPORTAR, VAR_RESTAURAR, EXPORTAR | Versión, diferencias y autor | policy | Observados |
| Lecturas sensibles | CONSULTAR_SEGURIDAD, CONSULTAR_AUDITORIA, CONSULTAR_CAMBIOS, CONSULTAR_INVENTARIO, CONSULTAR_OPERACIONES, CONSULTAR_CLIENTE, CONSULTAR_CAJA, CONSULTAR_VARIABLES | Perfil, recurso y referencia disponible | A, N, trade, dashboard | Observados |
| Descargas y preparación local | EXPORTAR_AUDITORIA, EXPORTAR_CAJA, PREPARAR_CSV, PREPARAR_PDF | Informe, formato y cantidad cuando la genera el servidor | A, accounting-issues | Aserción de autorización, evento y CSV correlacionado |
| Operaciones denegadas y fallidas | AUTORIZACION_DENEGADA, RECHAZAR_…, SOLICITUD_FALLIDA o acción de negocio rechazada | Ruta tipada, permiso o causa, estado y correlación | audit.test, audit-http, A | Aserción de 401, 403, 409 y clasificación de 500 |
| Integridad de la bitácora | Protección contra UPDATE y DELETE | Evento y diferencias originales | A | PostgreSQL rechazó ambas modificaciones |

### Evidencia reproducible

La ejecución completa con las cinco variables de [testing.md](../testing.md#pruebas-automatizadas) aprobó 95 pruebas en 33 archivos. Sin servicios externos se ejecutaron 53 y se omitieron 42. Pasaron `npm run typecheck`, `npm run build`, `prisma validate` y ambos recorridos de Chromium. Se verificaron ocho migraciones en las bases nuevas. En la base local existente se aplicaron solo las dos pendientes, sin seed, conservando los recuentos de usuarios, movimientos, comprobantes y eventos.

Después de las corridas, la base de integración acumuló 92 acciones distintas. Ambas consultas de integridad devolvieron cero. La segunda comprueba nombres de columnas de primer nivel. Las aserciones con valores sintéticos de contraseña complementan esa comprobación.

```sql
SELECT count(*) AS cambios_sin_evento
FROM cambio_auditoria AS c
WHERE NOT EXISTS (
  SELECT 1 FROM evento_auditoria AS e WHERE e.correlacion = c.correlacion
);

SELECT count(*) AS cambios_con_columnas_de_credenciales
FROM cambio_auditoria
WHERE coalesce(antes, '{}') ?| ARRAY['token', 'token_hash', 'password_hash', 'password']
   OR coalesce(despues, '{}') ?| ARRAY['token', 'token_hash', 'password_hash', 'password'];
```

El arranque con `npm run dev` mostró disponibles la web en 8443, API en 3001, PostgreSQL en 55432, Adminer en 58080, Mailpit web en 58025 y SMTP en 51025. Se verificó la salud de la API también por el proxy Vite. Configurar un puerto distinto del que publicaba el contenedor de Adminer devolvió código 1, marcó ese destino como detenido y mantuvo el contenedor original.

### Límites verificados

- Para modificar una compra confirmada se conserva el circuito aprobado de anulación y nueva carga. No existe una ruta de edición directa de compras. La venta admite corrección versionada.
- El detalle se limita a datos de negocio permitidos. Los campos de contacto modificados se identifican sin replicar sus valores. Las contraseñas, hashes, cookies y enlaces no forman parte del contrato. Evitá incluir secretos en campos de texto libre.
- La protección SQL alcanza UPDATE y DELETE ordinarios. Un administrador del motor con permisos de DDL puede cambiar los disparadores. Operaciones directas en Adminer, cargas iniciales y scripts fuera del contexto HTTP no producen diferencias de solicitud. El mecanismo tampoco puede persistir un rechazo durante una caída total de PostgreSQL.
- El registro de preparación en el navegador acredita una solicitud autorizada. El sistema operativo controla el guardado y la impresión. Las búsquedas incrementales y los clics de navegación no generan eventos por tecla o interacción visual.
- Los límites por IP residen en cada proceso. La entrega pública se inicia en segundo plano para separar la respuesta del tiempo SMTP. Un fallo de entrega revoca el enlace y genera ENVIAR_CORREO con error. No hay cola persistente ni reintento automático tras reiniciar el proceso.
- Se verificó Podman local, incluido el acceso autenticado de Adminer, la consulta del esquema y SQL de lectura. Docker Compose y Windows quedaron sin ejecución. La suite emite una advertencia de consultas concurrentes de `pg` para una futura versión mayor.

En el panel general y en los indicadores de Stock, Producción y Contabilidad, elegí **Período → Histórico** para consultar todas las fechas con los demás filtros activos. Los gráficos históricos muestran los meses con registros. En **Contabilidad → Balances**, el botón **Histórico** limpia los límites de mes para consultar todos los períodos.

## Actividad funcional del 22 de diciembre de 2026

En Seguridad → Auditoría, buscá primero por usuario y día de Rosario para incluir intentos sin sesión. Abrí **Cambios vinculados** para ver la sesión y la vista. Con **ID de sesión** podés acotar la investigación y combinar módulo, acción, resultado y entidad. La consulta paginada fija un máximo de evento mientras navegás. Los eventos antiguos pueden carecer de sesión y vista.

| Operación | Evidencia obtenida en Chromium y PostgreSQL |
| --- | --- |
| Ingreso y apertura del panel | #1872 y #1875–1876, una apertura y una consulta |
| Selección de ventas | #1877–1881, año actual, producto terminado y artículo 16 |
| PDF y limpieza | #1882–1884, preparación, entrega al diálogo y vuelta al período inicial |
| Búsqueda de usuario | #1887, un evento al confirmar y salir del campo |
| Alta por invitación y permiso directo | #1888 y #1891, misma cuenta de prueba con CLI_VER |
| Salida y clave incorrecta | #1893 y #1894, sesión cerrada e intento rechazado atribuido al usuario |
| Expiración sin cookie y reporte de otra sesión | Pruebas de integración en audit-coverage.integration.test.ts, un único vencimiento y rechazo HTTP 409 |

[Sesión 206](evidencia-actividad/sesion-auditada.png) · [Filtro desplegado](evidencia-actividad/filtro-auditado.png) · [Intento rechazado](evidencia-actividad/ingreso-rechazado.png) · [Extracto cronológico de PostgreSQL](evidencia-actividad/eventos.json)

El servidor obtiene identidad y sesión de la autenticación. Las vistas, selecciones y detalles abiertos en memoria son datos informados por el cliente. Las operaciones persistidas tienen sus propios eventos del servidor. La API registra la hora de recepción de lecturas y verifica el formato, informe y sesión de cada resultado de exportación. La entrega al diálogo de impresión o el inicio de descarga dependen del navegador. El guardado del archivo queda fuera de su confirmación. Se omite el texto libre de las búsquedas y se preservan los identificadores seleccionados y filtros estructurados.

La API revisa hasta 100 sesiones vencidas por minuto y conserva como hora del evento la expiración real. El cierre también se intenta si llega una cookie vencida. La actualización condicional y el evento comparten transacción.

### Repetir el recorrido

Con una instancia de prueba local migrada, seed demo y Mailpit aislado, configurá `SIG_BROWSER_URL`, `SIG_TEST_MAILPIT_URL`, `SIG_TEST_DATABASE_URL` (misma base local terminada en `_test` que usa la API) y `SIG_SCREEN_DIR` (directorio existente). Con Playwright y Chromium disponibles ejecutá `node_modules/.bin/tsx scripts/actividad-auditoria.mjs`. El recorrido crea una cuenta de prueba y modifica sus permisos. Para verificar el extracto en esa base usá el identificador generado en la corrida.

```sql
SELECT id_evento, fecha_hora AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires' AS rosario,
       id_usuario, id_sesion, vista, accion, resultado, correlacion
FROM evento_auditoria
WHERE id_sesion = 206 OR id_evento = 1894
ORDER BY fecha_hora, id_evento;
```
