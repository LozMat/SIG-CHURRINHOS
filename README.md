# SIG-Churrinhos

Sistema de gestión de stock, producción por lote y contabilidad para el emprendimiento de churrinhos. Incluye seguridad, administración de usuarios, auditoría y un panel de gestión. El alcance de ambas entregas y las pruebas contra los diagramas están en [docs/verification.md](docs/verification.md).

La [matriz de aceptación](docs/aceptacion.md) reúne decisiones, pruebas y límites de la candidata. Para reproducirla seguí la [demostración](testing.md#demostración-de-la-candidata). El [inventario de reglas](docs/reglas.md) distingue las ubicaciones originales de las actuales.

La [segunda evolución operativa](docs/segunda-evolucion.md) incluye la matriz de auditoría, capturas y límites de verificación. En una instalación existente ejecutá `npm run db:generate` y `npm run db:migrate` antes de levantar esta versión. Las dos migraciones nuevas agregan la marca de contraseña temporal y el historial de cambios. Conservá los datos existentes sin volver a ejecutar el seed.

## Ejecutar en desarrollo

El flujo por defecto es **GNU/Linux**. Si clonás y ejecutás el proyecto con herramientas nativas de Windows, seguí [Windows con Git y PowerShell](#windows-con-git-y-powershell). Si trabajás dentro de WSL, usá el flujo de GNU/Linux con Git, Node y npm dentro de la distribución.

### GNU/Linux

Usá Node.js 22 LTS desde 22.12 con npm. Para iniciar PostgreSQL y Mailpit localmente, usá Docker con Compose o Podman, que viene incluido en Bazzite.

Si todavía no tenés `.env`, crealo con `cp .env.example .env`. Ejecutá cada paso después de que termine correctamente el anterior.

```bash
npm ci
npm run dev:services
npm run db:migrate
npm run db:seed:demo
npm run dev
```

`npm run dev` levanta los servicios locales y comprueba frontend, API, PostgreSQL, Adminer y las dos interfaces de Mailpit. `npm run dev:services` permite prepararlos antes de migrar. Para servicios propios usá `SIG_EXTERNAL_SERVICES=1`. Con hosts externos no se gestionan contenedores. Producción usa `npm start` y no necesita la infraestructura de desarrollo.

- [Adminer](http://127.0.0.1:58080/) permite consultar esquemas, relaciones, filas y ejecutar SQL con el acceso PostgreSQL de `DATABASE_URL`. Elegí **PostgreSQL**, conservá el servidor sugerido (`postgres` en Compose, `10.0.2.2:55432` en Podman con pasta) e ingresá usuario, contraseña y base de tu entorno. Cada cambio SQL directo omite las validaciones de negocio. Reservalo para tareas administrativas autorizadas.
- [Mailpit](http://127.0.0.1:58025/) recibe el correo SMTP local en 51025. Si figura detenido, revisá `podman ps -a` o `docker ps -a` y ejecutá `npm run dev:services`. El puerto 8025 es interno. Para trabajar desde otra máquina usá el reenvío privado descrito más abajo.
- Configurá `ADMINER_PORT`, `MAILPIT_WEB_PORT`, los puertos de `SMTP_URL` y `DATABASE_URL` en `.env`. Se publican solo en 127.0.0.1. Podman conserva los puertos al reiniciar un contenedor existente. Ante diferencias revisá `podman port` y la configuración antes de recrearlo, conservando el volumen. El administrador de Podman requiere pasta con `--map-host-loopback`.

`npm run dev:services` usa Docker Compose si está disponible y, en su ausencia, usa Podman directamente. Espera a que PostgreSQL acepte conexiones por TCP. Con Podman, reutiliza los contenedores `sig-churrinhos-postgres`, `sig-churrinhos-mailpit` y `sig-churrinhos-adminer` y el volumen `sig-churrinhos-data`. Si la migración devuelve `P1001` o el seed devuelve `ECONNREFUSED`, verificá primero este paso y la dirección `DATABASE_URL` de `.env`.

Si ya tenés una instancia de PostgreSQL y un servidor SMTP, podés empezar en `npm ci`. Configurá `DATABASE_URL`, `SMTP_URL` y `MAIL_FROM` en `.env` y ejecutá la carga demo sobre una base de demostración.

- Aplicación en [localhost:8443](http://localhost:8443).
- Bandeja de verificación y recuperación en [localhost:58025](http://localhost:58025).
- PostgreSQL en `localhost:55432` y API interna en `localhost:3001`.

Para elegir otro puerto web, usá `PORT=5173 npm run dev`. En PowerShell, asigná `$env:PORT=5173` antes de ejecutar el comando. Si publicás la aplicación, configurá `APP_URL` con su URL HTTPS para los enlaces de correo y la cookie segura.

### Puertos para VS Code Tunnels

Abrí la raíz del proyecto en una ventana remota de confianza y ejecutá en la terminal integrada una vez configurado el entorno:

```bash
npm run dev:services
npm run dev
```

El primer comando inicia o reutiliza PostgreSQL, Mailpit y Adminer. El segundo comprueba puertos, inicia Express y Vite y verifica también el proxy. [La configuración del workspace](.vscode/settings.json) solicita a VS Code detectar las URL de la terminal y restaurar los puertos anteriores. La columna de salud refleja pruebas locales. El cliente de VS Code controla el reenvío y la autenticación. Verificá **Privado** en Puertos y abrí cada dirección en el navegador externo. Adminer bloquea su inclusión en un marco.

| Destino HTTP en el anfitrión | Uso |
| --- | --- |
| 8443 | Aplicación y API por `/api` |
| 58080 | Adminer con PostgreSQL y el servidor sugerido |
| 58025 | Bandeja de Mailpit |
| 3001 | Diagnóstico opcional en `/api/health` |

Si falta una dirección, ejecutá `npm run dev:ports` para volver a emitir las URL verificadas. Si el cliente sigue sin detectarla, usá **Reenviar un puerto** solo para esa dirección. Conservá HTTP como protocolo de destino aun si el túnel ofrece HTTPS en el navegador. El comando devuelve un código de error si no pudo comprobar todos los servicios.

Si la dirección reenviada es HTTPS, copiá el origen completo de **la web** en `APP_URL` dentro de `.env` y reiniciá `npm run dev`. Vite admitirá ese host y la API usará ese origen para las solicitudes del navegador y los enlaces de correo. PostgreSQL (55432) y SMTP (51025) usan TCP y permanecen disponibles para sus clientes locales.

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
5. Ejecutá estos comandos en orden. `npm.cmd` permite usar npm desde PowerShell aunque la política de scripts impida ejecutar `npm.ps1`.

   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   npm.cmd ci
   npm.cmd run dev:services
   npm.cmd run db:migrate
   npm.cmd run db:seed:demo
   npm.cmd run dev
   ```

La aplicación queda en [localhost:8443](http://localhost:8443) y Mailpit en [localhost:58025](http://localhost:58025). Para cargar la actividad histórica, ejecutá `npm.cmd run db:seed:showcase` después del seed inicial.

Al abrir esta carpeta con VS Code Remote Tunnels, la pestaña **Puertos** muestra el nombre de cada servicio cuando reenviás su puerto. Las etiquetas se definen en [`.vscode/settings.json`](.vscode/settings.json).

## Datos de demostración

`npm run db:seed:demo` carga usuarios, roles, permisos, catálogo, stock inicial, recetas, dos lotes finalizados, un cliente recurrente, precios, operaciones contables y un balance. La carga se puede repetir. Todas estas cuentas locales usan **`SigDemo!2026`**.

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

- En Seguridad → Usuarios, **Restablecer contraseña** asigna una clave temporal. Solo un administrador autorizado puede hacerlo. El próximo ingreso exige cambiarla. **Enviar enlace por correo** conserva el circuito por correo para cuentas verificadas. Para una cuenta pendiente elegí **Reenviar activación**. La recuperación personal se inicia desde **Olvidé mi contraseña**.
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
