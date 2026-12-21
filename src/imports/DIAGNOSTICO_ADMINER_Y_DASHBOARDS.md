# Diagnóstico de Adminer y de la pantalla blanca en Indicadores

> Registro anterior a la corrección. Consultá [PROGRESS.md](../../PROGRESS.md) para ver qué se corrigió y qué falta confirmar en el cliente remoto.

Registro del 21 de diciembre de 2026, 13:38, hora de Rosario. Se probó la instancia de desarrollo que estaba ejecutándose, con Chromium, Vite en 8443, Express en 3001 y los contenedores Podman existentes. Las pruebas de navegador generaron sesiones y eventos normales de auditoría.

## Adminer

- `npm run dev:ports` informó disponibles los seis servicios. Podman mostró `127.0.0.1:58080 → 8080/tcp` para Adminer. El puerto que corresponde reenviar desde VS Code es **58080**.
- Una navegación directa a `http://127.0.0.1:58080/` devolvió HTTP 200. Desde el formulario, Chromium eligió PostgreSQL, usó el servidor sugerido y autenticó con las credenciales locales. Se pudo ver la tabla de usuarios y ejecutar un SELECT de una constante. Esto verifica también la conexión entre contenedores.
- La respuesta incluye `X-Frame-Options: deny`. Una vista previa que intente incrustar Adminer en un marco puede quedar bloqueada. Además, la prueba HTTPS directa contra el puerto 58080 falló durante TLS. El servicio de destino habla HTTP.
- El diagnóstico remoto queda abierto. La sesión privada del usuario en VS Tunnels y el error de su navegador no estuvieron disponibles en esta prueba.

**Acción sugerida.** En la pestaña Puertos de la ventana conectada a la máquina del proyecto, agregar 58080, seleccionar HTTP como protocolo de origen y visibilidad privada. Usar **Abrir en el navegador** para navegar a la dirección reenviada en una pestaña independiente. La dirección externa puede usar HTTPS. Si aparece el formulario, comprobar que el sistema elegido sea PostgreSQL y conservar el servidor sugerido por el contenedor. Si el formulario nunca aparece, registrar el estado de la solicitud de documento y si el bloqueo ocurre al autenticar el túnel, al conectar al puerto o al incrustar la página.

## Dashboards

Se inició sesión en Chromium contra la aplicación de desarrollo y se navegó desde la barra lateral al panel general y a Indicadores de cada módulo. Las cuatro peticiones efectivas a `/api/dashboard` devolvieron 200.

| Área | Gráficos canvas renderizados | Resultado local |
| --- | ---: | --- |
| Panel de gestión | 6 | Vista con contenido |
| Stock | 2 | Vista con contenido |
| Producción | 4 | Vista con contenido |
| Contabilidad | 8 | Vista con contenido |

Se observaron peticiones canceladas seguidas de respuestas 200 y renderizado correcto. Por sí sola, una entrada cancelada en Red no identifica la causa.

**Fallo reproducible.** En una sesión nueva de Chromium se interceptó únicamente la descarga de `/src/components/dashboard/DashboardSections.tsx` antes de abrir el panel. Se usó Playwright con `page.route('**/dashboard/DashboardSections.tsx*', route => route.abort('failed'))`. La API general respondió 200. El navegador registró `net::ERR_FAILED` en ese módulo y una excepción de página. La raíz React terminó con cero caracteres visibles y cero gráficos. Esta prueba reproduce el síntoma y demuestra que una descarga fallida puede desmontar la aplicación. La petición original que falló en la sesión del usuario sigue sin identificar.

En `src/components/Dashboard.tsx`, `React.lazy` carga las secciones y `Suspense` muestra la espera. En este recorrido falta un límite de errores que contenga el rechazo de la importación o una excepción del renderizado. Por separado, Vite devolvió 403 para un host de prueba ajeno a los permitidos. La configuración local consultada no tenía definido `APP_URL`. Un 403 en el documento inicial es un caso diferente de la caída producida al entrar a Indicadores.

## Prompt para implementar y verificar la corrección

Investigá el acceso privado a Adminer por VS Tunnels y corregí la pantalla blanca de los dashboards de SIG-Churrinhos usando este registro como punto de partida.

1. Para Adminer, verificá la navegación externa por 58080 y conservá las restricciones de acceso y de marcos. Documentá la diferencia entre el protocolo del servicio, la dirección reenviada y el servidor PostgreSQL que usa Adminer. Confirmá formulario, autenticación y una consulta de lectura.
2. En el navegador que presenta la falla, activá Conservar registro en Red y Consola. Reproducí desde una sesión nueva y registrá la primera excepción, la ruta y estado HTTP del primer recurso fallido y el estado de la consulta de indicadores. Omití cookies, tokens, credenciales y contenido comercial. Si Vite rechaza el host, verificá el origen exacto de la web reenviada en APP_URL y reiniciá el entorno.
3. Agregá un límite de errores alrededor del contenido del dashboard que preserve la navegación. Mostrá una acción de recuperación que vuelva a cargar realmente el módulo. React.lazy conserva la promesa rechazada, por lo que volver a renderizar la misma instancia puede repetir el error. Una recarga explícita iniciada por el usuario es una recuperación comprobable.
4. Ejecutá el recorrido normal en las cuatro áreas y repetí con la descarga del módulo interrumpida. Verificá que se vea el error, que sea posible cambiar de módulo y que, una vez restablecida la descarga, la acción de recuperación muestre nuevamente los indicadores. Probá también una respuesta fallida de la API para conservar su tratamiento diferenciado.
