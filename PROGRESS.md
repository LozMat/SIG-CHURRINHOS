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
