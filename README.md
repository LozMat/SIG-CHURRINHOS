# SIG-Churrinhos

Sistema de gestión de stock, producción por lote y contabilidad para el emprendimiento de churrinhos. Incluye seguridad, administración de usuarios, auditoría y un panel de gestión. El alcance de ambas entregas y las pruebas contra los diagramas están en [docs/verification.md](docs/verification.md).

La [matriz de aceptación](docs/aceptacion.md) reúne decisiones, pruebas y límites de la candidata. Para reproducirla seguí la [demostración](testing.md#demostración-de-la-candidata). El [inventario de reglas](docs/reglas.md) distingue las ubicaciones originales de las actuales.

La [segunda evolución operativa](docs/segunda-evolucion.md) incluye la matriz de auditoría, capturas y límites de verificación. En una instalación existente ejecutá `npm run db:generate` y `npm run db:migrate` antes de levantar esta versión. La migración de productos convierte los saldos, lotes, movimientos y precios a kg según el peso unitario registrado. Hacé una copia de la base y revisá los pesos antes de migrar. Para una base de trabajo conservá los datos existentes sin volver a ejecutar el seed.

## Ejecutar en desarrollo

El flujo por defecto es **GNU/Linux**. Si clonás y ejecutás el proyecto con herramientas nativas de Windows, seguí [Windows con Git y PowerShell](#windows-con-git-y-powershell). Si trabajás dentro de WSL, usá el flujo de GNU/Linux con Git, Node y npm dentro de la distribución.

### GNU/Linux

Usá Node.js 22 LTS desde 22.12 con npm. Para los contenedores, el proyecto usa Docker Compose si está disponible y, en su ausencia, Podman (incluido en Bazzite). Si trabajás por VS Code Tunnels, abrí la raíz del proyecto en la ventana remota y usá su terminal integrada.

**Primera instalación con una base de demostración nueva**

```bash
test -f .env || cp .env.example .env
npm ci
npm run dev:services
npm run db:migrate
npm run db:seed:demo
npm run dev
```

El paso `db:seed:demo` carga los [usuarios y datos de demostración](#datos-de-demostración). Omitilo si ya tenés una base con datos. Para una nueva base de trabajo, seguí las instrucciones de inicialización con `db:seed` en esa misma sección.

### Arranque diario

Con el proyecto instalado y la base migrada, ejecutá estos dos comandos desde la raíz.

```bash
npm run dev:services
npm run dev
```

El primero inicia o reutiliza PostgreSQL, Adminer y Mailpit. El segundo comprueba los puertos, inicia la API y la web y verifica el proxy `/api`. Para consultar los puertos efectivos y la salud local, ejecutá **`npm run dev:ports`** en otra terminal. El comando devuelve un código de error si no puede comprobar todos los servicios.

### Puertos de desarrollo

Estos son los valores predeterminados de [`.env.example`](.env.example) y los [scripts de desarrollo](scripts/dev-config.mjs). Desde otra computadora, usá las direcciones privadas de [VS Code Tunnels](#puertos-para-vs-code-tunnels).

| Servicio | Acceso desde el anfitrión | Puerto interno del contenedor | Configuración en `.env` | Reenvío |
| --- | --- | --- | --- | --- |
| Aplicación | [http://127.0.0.1:8443](http://127.0.0.1:8443/) | — | `PORT` | Privado, incluye `/api` |
| Adminer | [http://127.0.0.1:58080](http://127.0.0.1:58080/) | 8080 | `ADMINER_PORT` | Privado |
| Mailpit Web | [http://127.0.0.1:58025](http://127.0.0.1:58025/) | 8025 | `MAILPIT_WEB_PORT` | Privado |
| API Express | [http://127.0.0.1:3001/api/health](http://127.0.0.1:3001/api/health) | — | `API_PORT` | Privado, opcional para diagnóstico |
| PostgreSQL | `localhost:55432` | 5432 | Puerto de `DATABASE_URL` | Solo local |
| Mailpit SMTP | `localhost:51025` | 1025 | Puerto de `SMTP_URL` | Solo local |

Si 8443 está ocupado, usá `PORT=5173 npm run dev`. En PowerShell, asigná `$env:PORT=5173` antes de ejecutar el comando. Podman conserva los puertos de los contenedores existentes. Si difieren de `.env`, revisá `podman port` para el contenedor afectado y conservá el volumen de datos.

### Credenciales de PostgreSQL y Adminer

Abrí **Adminer en el puerto 58080** y completá el formulario con estos valores si creaste la base con [`.env.example`](.env.example) sin modificar. Son credenciales públicas de ejemplo para desarrollo local. Para entrar en la aplicación usá las [cuentas de demostración](#datos-de-demostración).

| Campo de Adminer | Valor predeterminado |
| --- | --- |
| Sistema | PostgreSQL |
| Servidor | Conservá el sugerido. En Podman con pasta es `10.0.2.2:55432` y en Docker Compose es `postgres` |
| Usuario | `sig` |
| Contraseña | `sig_dev_local` |
| Base de datos | `sig_churrinhos` |

La API, Prisma y los clientes SQL ejecutados en el anfitrión usan esta conexión de ejemplo.

```dotenv
DATABASE_URL=postgresql://sig:sig_dev_local@localhost:55432/sig_churrinhos?schema=public
```

Si personalizaste la instalación, consultá `DATABASE_URL` en tu `.env`. El usuario y la contraseña aparecen antes de `@` y el nombre de la base después del puerto. Adminer se conecta desde su propio contenedor, donde `localhost` apunta al propio Adminer. Cambiar la contraseña en `.env` por sí solo no actualiza la de una base ya inicializada. Mantené las claves privadas fuera del repositorio y usá credenciales propias en producción.

Para comprobar la conexión desde **Comando SQL** en Adminer, ejecutá `SELECT current_database(), current_user;`. Los cambios directos por SQL omiten las validaciones de negocio.

### Puertos para VS Code Tunnels

[La configuración del workspace](.vscode/settings.json) solicita a VS Code detectar las URL de la terminal y restaurar los puertos anteriores. El panel de npm comprueba la disponibilidad local. El cliente de VS Code controla el reenvío y la autenticación.

1. En **Puertos**, verificá la visibilidad **Privado** y abrí la dirección reenviada de la web (8443), Adminer (58080) o Mailpit (58025) en el navegador externo. Adminer bloquea la vista previa incrustada.
2. Si falta una dirección, ejecutá `npm run dev:ports` en la terminal integrada. Si el cliente sigue sin detectarla, usá **Reenviar un puerto** con el puerto del anfitrión. Conservá HTTP como protocolo de destino aunque el navegador use HTTPS.
3. Si la dirección reenviada de la aplicación usa HTTPS, copiá su origen completo en `APP_URL` dentro de `.env` y reiniciá `npm run dev`. Vite admitirá ese host y la API usará ese origen para la sesión y los enlaces de correo.

Para diagnosticar Adminer mediante Remote Tunnels, copiá la dirección HTTPS privada de 58080 desde **Puertos** a `ADMINER_TUNNEL_URL` en `.env`. Los comandos de desarrollo consultan el estado del agente y prueban esa URL desde el anfitrión con autenticación anónima y redirecciones desactivadas. El destino interno del reenvío usa HTTP. Para comprobar la sesión privada, abrí la dirección externa en una pestaña del navegador remoto, iniciá sesión en VS Code y luego en Adminer. Consultá una tabla y ejecutá `SELECT current_database(), current_user;`. [Reenvío de puertos en VS Code](https://code.visualstudio.com/docs/debugtest/port-forwarding).

Si el navegador muestra `ERR_HTTP2_PROTOCOL_ERROR` aunque Adminer registre HTTP 200, ejecutá `npm run dev:services` para aplicar la configuración de transporte incluida. El arranque comprueba el tamaño del formulario en bytes. Podman actualiza el contenedor existente y lo reinicia cuando cambia esta configuración.

### Servicios propios y diagnóstico

Para usar PostgreSQL y SMTP propios, configurá `SIG_EXTERNAL_SERVICES=1`, `DATABASE_URL`, `SMTP_URL` y `MAIL_FROM`. Con hosts externos tampoco se gestionan contenedores. Producción usa `npm start` y prescinde de la infraestructura de desarrollo.

Ante `P1001` o `ECONNREFUSED`, revisá `DATABASE_URL` y la salida de `npm run dev:services`. Para comprobar el estado de los contenedores usá `podman ps -a` o `docker ps -a`. Podman reutiliza `sig-churrinhos-postgres`, `sig-churrinhos-mailpit`, `sig-churrinhos-adminer` y el volumen `sig-churrinhos-data`. Adminer requiere pasta con `--map-host-loopback` en Podman.

### Windows con Git y PowerShell

1. Si todavía no tenés Git, instalalo con `winget install --id Git.Git --exact --source winget` o descargá el [instalador de Git para Windows](https://git-scm.com/download/win). Abrí una terminal nueva después de instalarlo.
2. Cloná el repositorio y ejecutá el [validador de Windows](scripts/setup-windows.ps1) desde su raíz.

   ```powershell
   git clone https://github.com/LozMat/SIG-CHURRINHOS.git
   Set-Location SIG-CHURRINHOS
   powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\setup-windows.ps1
   ```

3. Si faltan Node o Docker, agregá `-Install` al comando del validador. WinGet descarga los instaladores de Node.js 22 y Docker Desktop según lo que falte. Si ya tenés una versión de Node incompatible, seleccioná una compatible y volvé a validar. Si WinGet no está disponible, instalá [Node.js 22 con el MSI para Windows](https://nodejs.org/en/download) y [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) desde sus sitios oficiales.
4. Tras instalar, abrí Docker Desktop con el motor de contenedores Linux. Seguí la [configuración de WSL 2 de Docker](https://docs.docker.com/desktop/features/wsl/) si Docker te pide habilitarla. Abrí una terminal nueva en el repositorio y ejecutá el validador de nuevo. Comprueba Node, npm, Compose y la conexión al motor. Si ya tenés PostgreSQL y SMTP configurados en `.env`, pasale `-ExternalServices` y empezá el bloque siguiente en `npm.cmd ci` después de preparar `.env`.
5. Para una instalación nueva de demostración, ejecutá estos comandos en orden. `npm.cmd` permite usar npm desde PowerShell aunque la política de scripts impida ejecutar `npm.ps1`.

   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   npm.cmd ci
   npm.cmd run dev:services
   npm.cmd run db:migrate
   npm.cmd run db:seed:demo
   npm.cmd run dev
   ```

La aplicación queda en [localhost:8443](http://localhost:8443) y Mailpit en [localhost:58025](http://localhost:58025). Para cargar la actividad histórica, ejecutá `npm.cmd run db:seed:showcase` después del seed inicial.

Para los siguientes arranques usá `npm.cmd run dev:services` y `npm.cmd run dev`. Consultá los [puertos de desarrollo](#puertos-de-desarrollo) y las [credenciales de PostgreSQL y Adminer](#credenciales-de-postgresql-y-adminer).

## Datos de demostración

En una base nueva, `npm run db:seed:demo` carga usuarios, roles, permisos, catálogo, stock, recetas, dos lotes finalizados, cinco clientes, 26 ventas, cinco compras, un egreso y un balance. Cada cliente tiene al menos cinco ventas.

Si ya usás **una base de demostración** y querés ampliar la muestra, ejecutá `npm run db:migrate` y luego `npm run db:seed:demo`. Se agregan las operaciones que faltan por comprobante, con sus movimientos reales de stock y caja. Se completan precios ausentes de artículos de ejemplo y se conserva cualquier precio existente, incluido cero. Si hay actividad nueva, se genera una versión del balance. La carga requiere existencias suficientes para las ventas de muestra.

Los productos terminados se venden y registran en kg. En **Producción → Nuevo lote**, el campo **Unidad del objetivo** permite ingresar piezas enteras. Por ejemplo, 50 unidades de chocolate de 0,100 kg equivalen a 5 kg. Revisá el peso por unidad en **Stock → Productos**. Las materias primas conservan su unidad de consumo.

Todas estas cuentas locales usan **`SigDemo!2026`**.

| Usuario | Rol |
| --- | --- |
| `admin` | Administrador |
| `stock` | Responsable de Stock |
| `produccion` | Responsable de Producción |
| `auditor` | Auditor |
| `contable` | Contable |
| `vendedor` | Vendedor |

Para inicializar una base de trabajo, fijá `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD` con una contraseña propia, ejecutá `npm run db:migrate` y después `npm run db:seed`. Esta modalidad carga la cuenta inicial, permisos, roles, categorías y unidades. Las cuentas nuevas verifican el correo y esperan asignación de permisos por un administrador.

Si ya usabas una base de una versión anterior, ejecutá `npm run db:migrate` antes de volver a levantar la aplicación. Las migraciones de gestión requieren la extensión PostgreSQL `unaccent` disponible y permisos para instalarla. Incorporan nuevos permisos en perfiles iniciales reconocibles. Revisá los perfiles personalizados en Seguridad. La actualización también recupera la lectura de lotes (`PRD_LOTES_VER`) en las bases que todavía tienen la matriz inicial anterior de Auditor. En **Seguridad → Acceso por usuario**, elegí el usuario y **Consultar stock** para otorgar la lectura del catálogo. La confirmación indica el código y la cuenta que lo recibió.

### Actividad histórica para la defensa

Después de migrar y ejecutar `db:seed:demo`, cargá los tres meses calendario completos anteriores al actual y abrí el panel con **Últimos tres meses completos**.

```bash
npm run db:seed:showcase
npm run dev
```

El comando registra las operaciones con referencias `HIST-` y conserva los datos manuales. Podés ejecutarlo dos veces para verificar la misma carga. [Configuración, semilla y validaciones](docs/showcase.md)

### Reinicializar la base local

Con PostgreSQL en ejecución y la aplicación detenida, indicá la base de desarrollo o pruebas con `DB_RESET_TARGET`. El valor debe coincidir con `host:puerto/base` en `DATABASE_URL`. Para la configuración de `.env.example`, usá el siguiente comando y escribí `localhost:55432/sig_churrinhos` cuando se pida confirmación.

```bash
NODE_ENV=development DB_RESET_TARGET=localhost:55432/sig_churrinhos npm run db:reset
```

En PowerShell, asigná `$env:NODE_ENV='development'` y `$env:DB_RESET_TARGET='localhost:55432/sig_churrinhos'`, y ejecutá `npm run db:reset`. El comando elimina las operaciones de la base confirmada y carga los datos iniciales de `db:seed:demo`. Para volver al estado inicial después de la defensa, repetí `db:reset` y ejecutá `npm run dev`. Para sostener los casos contables que requieren meses vacíos, usá una base aparte con el seed inicial. [Pruebas por preparación](testing.md#preparar-el-entorno)

## Criterios operativos

- En **Seguridad → Usuarios → Cambiar contraseña manualmente**, buscá por nombre, usuario o correo y elegí una cuenta. También podés usar **Cambiar contraseña** en su fila. Ingresá dos veces la clave temporal y confirmá. Solo un administrador con gestión de usuarios y roles puede asignarla a otra cuenta verificada y habilitada dentro de su alcance. Se invalidan sesiones y enlaces anteriores. El próximo ingreso exige cambiarla. **Enviar enlace por correo** conserva el circuito por correo para cuentas verificadas. Para una cuenta pendiente elegí **Reenviar activación**. La recuperación personal se inicia desde **Olvidé mi contraseña**.
- En desarrollo privado, con `npm run dev` y la API, PostgreSQL y SMTP locales, un correo desconocido muestra [el aviso de registro](docs/evidencia-a02/correo-no-registrado.png). Podés corregir la dirección o registrarte sin volver a escribirla. Quien tenga acceso al entorno puede averiguar si una cuenta existe. Mantené el túnel privado. Para ocultar esta información también en desarrollo, configurá `SIG_RECOVERY_HINTS=0` en `.env` y reiniciá el servidor. Con `npm start` o `NODE_ENV=production` la respuesta es uniforme.
- Para investigar una solicitud, buscá el encabezado `X-Correlation-ID` en Seguridad → Auditoría → Correlación y abrí **Cambios vinculados**. El acceso requiere permiso de auditoría.
- Los paneles conservan filtros compatibles al cambiar de módulo. **Limpiar filtros** vuelve al mes en curso. El filtro por artículo selecciona comprobantes completos. Ventas y compras se agrupan por fecha contable y los cobros y pagos por fecha efectiva. El stock indica el saldo actual. Los intervalos se interpretan en Hora de Rosario.

- El inventario cambia por movimientos trazables. Las anulaciones conservan el original y registran su compensación.
- Los productos se gestionan en kg o unidades enteras (`u`). Cada insumo conserva su unidad base. Iniciar valida disponibilidad sin reservar. Finalizar registra el consumo real y el resultado obtenido. Una pérdida opcional queda incluida en el consumo o en el descarte de producto.
- En Stock se mantienen el precio de venta y el costo de referencia en ARS por unidad base. El total editable del renglón incluye adicionales. Al cambiar la cantidad se conserva un importe manual hasta elegir **Volver al sugerido** o sustituir el artículo.
- Clientes permite el alta desde la venta, la inactivación y la consulta histórica. La reasignación de una venta confirmada requiere solicitud y aprobación. **Corregir venta** requiere permiso propio y conserva el cliente.
- Variables internas reúne políticas de stock, venta, producción, panel y búsqueda. Seguridad gobierna los accesos y las sesiones. La exportación JSON de política corresponde a la misma base y versiones de receta.
- La contabilidad de gestión usa ARS y criterio de caja. La compra o venta confirmada actualiza el inventario. Los balances reconocen pagos y cobros efectivos, incluyendo los parciales. El envío cobrado se registra como ingreso a medida que se cobra, con prioridad sobre los productos. El costo interno de envío se registra como egreso al confirmar.
- El límite inicial de descuento sobre productos es 5% para Vendedor y 15% con el permiso general de gestión contable. El permiso especial de autorización habilita hasta 100%.
- Cada mes muestra un solo balance, actualizado a partir de sus movimientos de origen. Los cierres anteriores preservan su trazabilidad. En un egreso recurrente podés elegir el primer vencimiento. En meses más cortos se usa el último día y luego se recupera el día elegido.

## Reportes PDF

Usá **Exportar PDF** en el panel de gestión, en las pestañas de indicadores o en las tablas de los módulos. En el diálogo de impresión, elegí **Guardar como PDF**. Los reportes incluyen la fecha de emisión en hora de Rosario y los filtros aplicados. Los indicadores incluyen los gráficos y sus valores. Las planillas y los balances incluyen los totales de la vista, y el detalle del balance mensual identifica la versión.

Los reportes de auditoría y sesiones consultan todas las páginas autorizadas. El de auditoría usa los filtros aplicados con el botón **Aplicar filtros**. En los gráficos con selector de unidad se usa la unidad seleccionada.

## Compilar y verificar

```bash
npm run typecheck
npm test
npm run build
npm start
```

`npm start` sirve el frontend compilado y la API en el mismo puerto. El entorno conserva la configuración de PostgreSQL y SMTP de `.env`. La documentación de capas, patrones y persistencia está en [docs/architecture.md](docs/architecture.md).

Las pruebas con PostgreSQL y Mailpit se habilitan con variables que apuntan a servicios aislados. [Comandos de integración y casos manuales](testing.md#pruebas-automatizadas)
