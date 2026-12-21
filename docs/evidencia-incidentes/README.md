# Verificación de estabilidad en Chromium

Usar una instalación **demo local** con datos de actividad, productos, clientes, ventas y compras. Ambos scripts abren sesiones reales y generan eventos de auditoría. El primero compara las consultas de la web con lecturas de la base indicada en .env. El segundo usa esas credenciales para Adminer. No ejecutar contra producción ni con servicios de origen desconocido.

## Recorrido por las vistas

Con la aplicación iniciada según el [README](../../README.md#puertos-para-vs-code-tunnels), desde otra terminal de la raíz, en GNU/Linux:

```bash
QA=$(mktemp -d)
npm install --prefix "$QA" playwright@1.66.1
"$QA/node_modules/.bin/playwright" install chromium
export NODE_PATH="$QA/node_modules"
export SIG_SCREEN_DIR="$QA/capturas"
node_modules/.bin/tsx scripts/estabilidad.mjs
```

Se puede indicar otra web local con SIG_BROWSER_URL. En esta sesión se usó Chromium portátil de @sparticuz/chromium 158.0.1 instalado en la carpeta temporal con SIG_PORTABLE_CHROMIUM=1. Revisar las capturas antes de compartirlas. Se limitaron los recortes y se ocultaron datos del perfil y montos.

## Proxy HTTPS de prueba

En dos terminales adicionales de la raíz iniciar una segunda instancia para esta prueba. Ejecutar cada línea en una terminal distinta.

```bash
APP_URL=https://localhost:58998 PORT=58996 API_PORT=58997 node --import tsx src/server/index.ts
APP_URL=https://localhost:58998 PORT=58996 API_PORT=58997 node_modules/.bin/vite --host 127.0.0.1
```

Desde la terminal con NODE_PATH ejecutar:

```bash
export SIG_TLS_DIR="$QA"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -keyout "$QA/qa-key.pem" -out "$QA/qa-cert.pem"
node_modules/.bin/tsx scripts/estabilidad-proxy.mjs
```

El proceso de prueba termina TLS en loopback y reenvía 58998 a 58996, 58995 a Mailpit 58025 y 58999 a Adminer 58080. Solo ese contexto desechable del navegador admite el certificado autofirmado. El script actualiza adminer-select.png con el resultado de una constante. Cerrar las dos instancias auxiliares con Ctrl+C. Este recorrido verifica HTTP, redirecciones, autenticación y consulta a través de un proxy. Quedan fuera la autenticación de Microsoft, el cliente de VS Code, WebSocket de HMR y el acceso desde otra máquina.

## Evidencia

- [Resultados de la sesión](resultados.txt) con conteos de canvas por vista. Las pantallas sin gráficos se comprueban por contenido, controles y ausencia de alertas. Las pruebas de fallos inducidos admiten diagnósticos de consola y exigen que las excepciones queden controladas.
- [Panel](panel.png) y [gráfico de existencias](grafico.png).
- [Pérdida de conexión](red.png) y [descarga de módulo interrumpida](modulo.png).
- [Consulta en Adminer](adminer-select.png).
