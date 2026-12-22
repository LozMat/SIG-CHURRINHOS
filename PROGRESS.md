# Estabilidad operativa · 21 de diciembre de 2026

El acceso desde otra computadora por el túnel privado sigue pendiente. El [registro previo](src/imports/DIAGNOSTICO_ADMINER_Y_DASHBOARDS.md) describe la reproducción. Las [pruebas y capturas](docs/evidencia-incidentes/README.md) y la [salida de la ejecución](docs/evidencia-incidentes/resultados.txt) permiten contrastar los resultados.

## 01 · Adminer · 49163ba y 65e5565

La indisponibilidad desde la computadora remota sigue sin causa confirmada. En el anfitrión, Podman publica 127.0.0.1:58080 a 8080 del contenedor. El destino responde HTTP, falla con TLS directo y prohíbe marcos mediante X-Frame-Options. Abrir la dirección privada en una pestaña independiente. La terminación de HTTPS corresponde al proxy.

En scripts/dev-services.mjs:80–93 Podman usa pasta y 10.0.2.2:55432 para PostgreSQL. No requiere DNS entre contenedores. Compose configura postgres como destino. Los contenedores Podman observados carecían de healthcheck nativo. scripts/dev-config.mjs:68–112 comprueba el formulario PostgreSQL y consulta la base por separado. scripts/estabilidad-proxy.mjs:71–104 verifica la cadena completa. En HTTP y detrás de HTTPS Chromium siguió dos redirecciones 302, conservó el origen, autenticó, leyó kg en unidad_medida y obtuvo 123456789 mediante SELECT. [Resultado de Adminer](docs/evidencia-incidentes/adminer-select.png).

## 02 · Arranque y reenvío · 49163ba

Las etiquetas por sí solas dejaban el descubrimiento a la configuración del cliente. .vscode/settings.json:2–39 activa detección por salida de terminal y restauración. scripts/dev-config.mjs:43–61 y 113–158 separa el inicio inferido por respuesta válida, TCP, salud de protocolo, estado de reenvío y acceso remoto. scripts/dev.mjs:5–23 previene instancias duplicadas. vite.config.ts:18–24 limita la escucha a loopback y permite el host de APP_URL. Ver [arranque y configuración](README.md#puertos-para-vs-code-tunnels).

Se ejecutaron dev:services y dev con Podman. Los seis servicios y el proxy respondieron. Un segundo dev detectó 8443 ocupado. Tras detener Adminer, dev:ports informó la caída y dev:services recuperó el mismo contenedor. PostgreSQL y SMTP permanecieron en loopback. Docker no estaba instalado.

La CLI remota local de VS Code 1.151.1 no enumeró en code --help un comando para controlar los puertos del cliente. No se encontraron code-tunnel ni devtunnel en PATH. El [reenvío de VS Code](https://code.visualstudio.com/docs/debugtest/port-forwarding) depende del cliente conectado por [Remote Tunnels](https://code.visualstudio.com/docs/remote/tunnels). Falta observar la pestaña Puertos y abrir las URL privadas desde ese cliente. Si cambia el origen HTTPS, actualizar APP_URL antes del arranque. No se habilitaron hosts arbitrarios.

## 03 · Pantalla blanca · 0537357

Con datos reales y conectividad local la falla espontánea no apareció. Al abortar solo la importación de DashboardSections.tsx la API respondió 200 y React dejó la raíz vacía. Suspense cubría la espera y faltaba contener el rechazo. src/components/Dashboard.tsx:19 y 157–190 separa la carga del módulo y ofrece recuperación. src/application/dashboardApi.ts:15–20 y dashboardResponse.ts:11–71 validan la estructura antes de presentar los datos. El mismo fallo ahora deja [aviso y navegación](docs/evidencia-incidentes/modulo.png). La recarga recuperó los gráficos.

La API usa rutas relativas en src/lib/api.ts:4–14 y el proxy de vite.config.ts:9–24. src/server/index.ts:32–50 controla el origen. Se comprobaron la sesión Secure y HttpOnly por HTTPS local y la coincidencia de origen de las respuestas API en la SPA. Las ocho migraciones estaban aplicadas. No se observaron fallas de Prisma, decimales, fechas o serialización en las consultas válidas. Para atribuir la causa del incidente remoto falta la primera excepción y la ruta y estado del primer recurso fallido de esa sesión, sin datos de autenticación.

## 04 · Fallos recuperables · 0537357 y 3db4c93

Un error de render podía desmontar la aplicación. index.html, src/main.tsx:8–10, src/App.tsx:29–36 y 174, src/components/ViewBoundary.tsx:5–39 y dashboard/Charts.tsx:31–49 aíslan inicio, módulo y gráfico. src/lib/api.ts:4–49 limita tiempos, comunica errores y avisa al vencer la sesión. Customers.tsx:117–145, Variables.tsx:26–44 y contabilidad/ContabilidadModule.tsx:69–85 distinguen consultas pendientes, fallidas y vacías.

Se inyectaron HTTP 503, 403, 401, JSON parcial, HTML, [corte de red](docs/evidencia-incidentes/red.png), fallo de canvas e importación fallida. Se verificaron reintento, retorno al login y persistencia de otros gráficos. Las inyecciones se hicieron en el panel general. No se cubrió cada combinación de error y vista ni se interrumpió la base en uso.

## 05 · Inventario y navegación · 3db4c93 y 65e5565

La SPA selecciona módulos por estado (src/config/modules.ts y src/App.tsx:128–157). La recarga restaura sesión y vuelve a la vista predeterminada. scripts/estabilidad.mjs:93–209 recorre las pantallas. Los detalles del resultado se conservan por vista en el registro.

| Módulo | Cobertura en navegador |
| --- | --- |
| General | 6 gráficos, importes de venta y compra y artículos activos contra SQL, período vacío y limpieza |
| Stock | Planillas mensuales, productos, materias primas, movimientos, 2 gráficos |
| Producción | Lotes, recetas, 4 gráficos |
| Contabilidad | Historial, filtros y detalles de venta y compra, movimientos, balances, balance general, 8 gráficos |
| Clientes y variables | Selección de cliente, detalle, apertura de reglas internas |
| Seguridad | Usuarios, roles y permisos, acceso por usuario, sesiones y política, auditoría sin coincidencias |
| Otros | Arquitectura, Mi cuenta, preparación de reporte con imágenes hasta beforeprint |

Proveedores carece de vista independiente. Los reportes se integran en las pantallas. No se guardó un PDF ni se ejercitaron todos los formularios de escritura.

## 06 · Regresión · 65e5565

La verificación anterior no detectaba el desmontaje tras una descarga fallida. scripts/estabilidad.mjs:20–67 y 210–278 registra consola, respuestas y excepciones, prueba fallos y el perfil vendedor. Chromium completó el recorrido con 82 respuestas API y cero excepciones sin controlar. React sí registró los errores inducidos que quedaron contenidos.

Pasaron typecheck y build. Vitest pasó 53 pruebas sin base adicional. En un PostgreSQL temporal pasó 92 de 95 con tres omitidas. Las dos de carga histórica pasaron luego en otra instancia aislada. En total se verificaron 94 casos distintos. Se omitió la prueba de reinicialización. Se conservaron los datos de desarrollo, con sesiones y eventos de auditoría normales. Persisten avisos de tamaño de bundle y de consultas concurrentes de pg. No se validaron otros navegadores ni una sesión remota real.

## 22 de diciembre de 2026 · Materias primas, lotes y catálogo en kg

- `src/server/dashboard/routes.ts`, `DashboardFilters.tsx`, `DashboardSections.tsx` y `dashboardResponse.ts` separan las ventas de las compras de insumos. La vista de materias primas mostraba el desglose de ventas, aunque las compras sí estaban en PostgreSQL. El filtro general de un insumo incluye lotes relacionados por versión de receta. Los indicadores detallan objetivo y cantidad obtenida por lote. [Compras de ejemplo](docs/evidencia-kg/compras.png) y [producción por lote](docs/evidencia-kg/por-lote.png).
- `src/App.tsx`, `lib/api.ts` y las consultas de Seguridad y Stock evitan enviar lecturas de efectos ya descartados. En la captura original los eventos de Seguridad formaban dos pares, separados por 1 y 2 ms dentro de cada par. Eran dos accesos a la vista. En Chromium, con StrictMode activo, dos aperturas de Seguridad pasaron de cuatro solicitudes a dos. Abrir el panel, filtrar y volver a enfocar pasó de seis solicitudes de indicadores a dos. El foco sigue consultando la sesión. Se preservaron los registros históricos y las consultas independientes.
- La migración y la regla [D10](DECISIONS.md#d10--kilogramos-insumos-y-accesos-al-panel) fijan el kg para productos terminados. `ProductionBatches.tsx` y `stock/production.ts` permiten un objetivo en unidades con validación del peso en la API. Se probó un objetivo de 50 piezas de 0,100 kg y un cierre de 5,3 kg en Chromium a 390 px.
- `prisma/initial-data.ts` amplía el catálogo y los comprobantes. El seed anterior conservaba precios nulos en artículos preexistentes. El [selector de ventas](docs/evidencia-kg/selector.png) diferencia precio por kg, saldo y alerta. La opción agotada tenía un fondo claro en el tema oscuro, aunque estaba deshabilitada. Se corrigieron el contraste, la marca de selección y el orden.
- Se probó la carga repetida en una copia aislada antes de actualizar la demo local. La base de desarrollo pasó de 239 a 267 operaciones y de 1 a 5 clientes, con al menos 5 ventas por cliente. Conservó 113 lotes y generó una nueva versión del balance. Los 10 productos tenían precio y saldo positivo al verificar. Las 5 compras vigentes de materia prima del 1 al 22 de diciembre sumaron $57.500. La suma firmada de movimientos coincidió con las existencias. El lote LOT-DEMO-094 pasó de 94 unidades a 9,4 kg, con 0,6 kg de merma.
- Pasaron typecheck, build y 95 pruebas Vitest. Las pruebas de integración, carga histórica y reinicialización usaron tres bases descartables independientes. El build advirtió por el tamaño de los archivos generados. En una ejecución sobre desarrollo venció la espera de 15 s del canvas de Contabilidad. La repetición con registro de navegación y respuestas completó las cuatro áreas con 78 respuestas y cero excepciones sin controlar. La causa de ese timeout puntual queda sin confirmar. [Registro de las pruebas](docs/evidencia-kg/resultados.txt). Las capturas proceden de una base de prueba con datos ficticios.

## 22 de diciembre de 2026 · Recuperación por correo

- Reproduje en Chromium el aviso genérico para una dirección ausente. `security/auth.ts` ya consultaba el correo normalizado. `security/router.ts` devolvía siempre el mismo texto y `LoginScreen.tsx` usaba una copia fija.
- El servidor diferencia cuatro resultados en desarrollo local. `securityApi.ts` lleva la respuesta a la pantalla. [Registrarme y Corregir correo](docs/evidencia-a02/correo-no-registrado.png) conservan la dirección. El modo público mantiene la respuesta uniforme de D09.
- Pasaron typecheck, build, 96 pruebas Vitest y los dos recorridos de `scripts/aceptacion-a02.mjs` con Chromium, PostgreSQL y Mailpit aislados. Se verificaron la ausencia de token y envío para una dirección desconocida, el acceso con contraseña recuperada y los controles de espera, elegibilidad y uso único. La API también respondió de forma uniforme con `SIG_RECOVERY_HINTS=0` y con `NODE_ENV=production`. Persisten los avisos de tamaño del paquete y consultas concurrentes de pg. Las pruebas del navegador se hicieron en el anfitrión local.

## 22 de diciembre de 2026 · Detalle de auditoría y cambio manual de contraseña

- `AccessLog.tsx` y `auditDetail.ts` interpretan los detalles de paneles y variables para la tabla y el PDF. Las etiquetas de filtros se comparten con `DashboardFilters.tsx` desde `domain/dashboard.ts`. Los registros y el CSV mantienen el original. [Detalle de una consulta de indicadores](docs/evidencia-a02/detalle.png).
- `UsersTable.tsx` ofrece el cambio manual desde la cabecera y desde la fila. Reutiliza `Search.tsx` con resultados dentro del diálogo, en páginas de 20 sobre las cuentas ya cargadas por Seguridad. Al escribir otra búsqueda se descarta el usuario seleccionado y se limpian las claves. La autorización y la validación en el servidor se conservan. [Buscador](docs/evidencia-a02/buscar-cuenta.png) y [asignación](docs/evidencia-a02/clave-manual.png).
- Pasaron typecheck, build, 56 pruebas sin conexión a base y la integración de clave temporal en PostgreSQL aislado. Chromium verificó ambos accesos, búsqueda por correo y usuario, selección con teclado, cambio de contraseña, auditoría y renovación al ingresar. Durante una repetición intermedia venció la espera del aviso de recuperación por correo. El recorrido final de `scripts/aceptacion-a02.mjs` pasó completo. Las capturas usan datos ficticios. Se comprobó la vista de auditoría en pantalla, sin inspección visual del PDF.

## 22 de diciembre de 2026 · Navegación entre listados y detalles

- Con 113 lotes, abrir el último dejaba el botón de cierre a −10.174 px del borde superior. `usePanelNavigation.ts` lleva el foco al contenido montado y lo devuelve al botón de origen al cerrar. En el mismo recorrido de escritorio el cierre quedó a 93 px. Las tablas de Producción y Stock se desplazan dentro de su columna.
- En Chromium local se probó alternar entre el primer lote y el último, repetir la selección y cerrar en [escritorio](docs/evidencia-navegacion/lote-1440.png) y [móvil](docs/evidencia-navegacion/lote-390.png). En escritorio se abrieron también los formularios de lotes, recetas, productos, materias primas, historial y movimientos de stock, operaciones, movimientos de caja, balances, reasignación de venta, roles y permisos. Se conservó el diálogo existente de permisos.
- Pasaron typecheck, build y 56 pruebas Vitest. Las 43 pruebas que requieren bases adicionales se omitieron en esta corrida. El build mantiene el aviso de tamaño. La prueba local de navegador usó la base de demostración sin confirmar operaciones ni ediciones.

## Histórico en indicadores y balances

El selector compartido admite consultas sin límites de fecha. Chromium verificó la selección en el panel general, Contabilidad, Producción y Stock. En la demo coincidieron con SQL los totales de 113 lotes y 134 ventas vigentes. La regresión de estabilidad completó 80 solicitudes API sin excepciones sin controlar. En la primera corrida una recarga interrumpió la espera de un gráfico. Pasaron typecheck, build y 56 pruebas Vitest. Se omitieron 43 pruebas que requieren bases adicionales.

## Adminer por Remote Tunnels

La CLI 1.151 informó agente Connected con enlace de editor. El workspace solicita reenvío HTTP de 58080 por detección de salida. El estado de la CLI no enumera los puertos efectivos. Los logs de Adminer incluyen GET 200 sin identificación del cliente remoto y los logs de remoteagent disponibles no contienen coincidencias de 58080. Con las cuatro direcciones privadas efectivas suministradas por el operador, las cuatro devolvieron HTTP 302 desde este anfitrión. El primer byte de 58080 llegó en 195 ms y la redirección apuntó al ingreso de GitHub del servicio de túneles. Queda pendiente observar el salto posterior en el navegador remoto autenticado y verificar SQL. El diagnóstico de arranque consulta el agente y, con ADMINER_TUNNEL_URL, la respuesta HTTPS externa.

### Prueba remota de retorno HTTP/2

El 22/12 a las 16:36:57 de Rosario, la petición identificada por `sig_probe=diagnostico22` llegó al contenedor y obtuvo 200 mientras el navegador remoto seguía esperando con `ERR_HTTP2_PROTOCOL_ERROR`. El operador confirmó que el formulario cargó en el mismo túnel privado con gzip desactivado y longitud explícita. La comparación aísla el problema al transporte de la respuesta. Ambos ajustes se probaron juntos.

El arranque configura la raíz de Adminer con `infra/adminer/transporte.ini` y `respuesta.php`. Podman aplicó la configuración y dos arranques consecutivos conservaron el proceso. Se retiró la página temporal de diagnóstico. El control de salud verifica el tamaño en bytes del formulario. Los cuerpos mayores de 2 MiB siguen por bloques. Quedan sin verificar las descargas grandes y Docker Compose. Los logs registraron GET de Comando SQL con 200, que por sí solos no certifican el resultado de una consulta.

El operador confirmó en la computadora remota el ingreso por la URL habitual de 58080, la apertura de una tabla y el resultado de `SELECT 1`. La sesión privada y el resultado visual fueron comprobados por el operador. El diagnóstico automático alcanza la redirección de autenticación.

## Auditoría funcional y reconstrucción de sesión

Se aplicaron las migraciones aditivas de sesión, vista y unicidad del resultado de exportación. Se incorporaron eventos de detalle en lotes, recetas, historial de artículos y operaciones. La planilla mensual identifica la categoría abierta. Las consultas registran los filtros efectivos y su hora de recepción. El vencimiento se audita incluso cuando el navegador ya eliminó la cookie.

Chromium recorrió ventas en el panel general, filtros, PDF, búsqueda, invitación, permiso, salida, autenticación fallida y consulta de la bitácora. Los eventos de la sesión 206 y el rechazo #1894 se cotejaron con PostgreSQL de prueba. [Matriz y capturas](docs/segunda-evolucion.md#actividad-funcional-del-22-de-diciembre-de-2026). La prueba de navegador cubrió este circuito. Los demás detalles abiertos en memoria se revisaron por código.

La suite completa con las bases aisladas y Mailpit pasó 100 pruebas en 34 archivos. Tras ampliar la cobertura se ejecutaron 12 pruebas de auditoría y paneles, incluida la validación de informes entre sesiones. Pasaron typecheck y build. Persisten los avisos de tamaño de Vite y de consultas concurrentes del cliente pg.

## Indicadores desplegables

Contabilidad, Inventario y Producción empiezan cerrados. En el panel general, Aplicar filtros confirma la selección, abre las secciones asociadas a los filtros específicos y desplaza el foco a la primera. Si solo se aplican fechas o artículos se abren todas las categorías disponibles. Los indicadores individuales conservan la actualización directa. El PDF incluye también las categorías cerradas.

Cada apertura registra DESPLEGAR_INDICADORES con módulo, sesión, vista y origen manual o por filtros. Chromium y PostgreSQL verificaron una apertura manual, el cierre sin evento adicional y una apertura al aplicar ventas con una sola consulta. La prueba de posición a 1280 × 720 detectó un margen excesivo y pasó después de ajustarlo. La regresión de estabilidad recorrió 135 peticiones sin excepciones sin controlar. Pasaron typecheck, build y 56 pruebas Vitest. La corrida de Vitest omitió 45 pruebas de integración.

## Lectura retroactiva de detalles de auditoría

El formateador compartido por la tabla y el PDF interpreta conteos, filtros contables y balances históricos. La tabla conserva las etiquetas aunque falte el subtítulo. Se mantuvo el contenido original de la bitácora. En Chromium, los eventos #1584 y #1572 mostraron 268 y 335 registros. De 307 detalles estructurados consultados en PostgreSQL, ninguno devolvió un objeto JSON como título. Pasaron typecheck, build y 58 pruebas. Se omitieron 45 de integración.

## Identificación de artículos en filtros de auditoría

La selección y la consulta del panel registran el nombre y el código del catálogo. Para eventos anteriores que solo contienen ID, la API consulta los artículos de la página en bloque y presenta su denominación actual. Si el detalle supera el límite de 500 caracteres conserva los filtros por ID. Los registros originales se mantienen intactos.

En Chromium se comprobaron la selección #1605, el filtro histórico #1606 y la nueva aplicación #1636. PostgreSQL confirmó el tipo PRODUCTO_TERMINADO, el ID 52 y la etiqueta Churrinho chocolate · PT-DEMO en el evento nuevo. Pasaron typecheck, build y 59 pruebas. Se omitieron 45 de integración.
