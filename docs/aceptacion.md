# Aceptación de la candidata de SIG-Churrinhos

20 de diciembre de 2026 · rama `main` · base `9bf55cdce86b951a32adc1dd20345438af7de0a2` · código y prueba de navegador `562581c`.

Este registro consolida las 130 decisiones y las cinco de precios y experiencia. RF-08 tiene prioridad en el tratamiento del importe. La guía de ejecución se encuentra en [testing.md](../testing.md#demostración-de-la-candidata), las reglas previas y sus ubicaciones en [reglas.md](reglas.md) y las decisiones de diseño en [D08](../DECISIONS.md#d08--gestión-comercial-y-trazabilidad).

## Ejecución y evidencia

Se trabajó en GNU/Linux con Node 22.23.4, PostgreSQL 17 y Mailpit en contenedores de uso exclusivo, con puertos locales. Los resultados corresponden a esta sesión. Las pruebas históricas figuran en [verification.md](verification.md).

| Control | Resultado observado |
| --- | --- |
| Base `9bf55cd` | `npm test` sin servicios dio 47 aprobadas y 31 omitidas. Con la base principal de prueba y correo, 75 aprobadas y 3 omitidas. Tipos y build correctos. Solo estaban sin seguimiento los tres documentos de entrada. |
| Persistencia | `npm run db:migrate` aplicó las seis migraciones desde cero. `npm run db:seed` en base separada y `npm run db:seed:demo` dos veces en `sig_verify_test`. Se conservaron 6 cuentas, 2 lotes, 4 operaciones y 1 cliente. En una demo con cuatro migraciones, la actualización registró 13 concesiones en cinco perfiles iniciales. |
| Tipos, esquema y build | `npm run typecheck`, `node_modules/.bin/prisma validate` y `npm run build` terminaron correctamente. Variables e indicadores se cargan por separado. |
| Vitest | `npm test` sin integración dio 51 aprobadas y 37 omitidas. Con `SIG_TEST_DATABASE_URL`, `SIG_TEST_SMTP_URL`, `SIG_TEST_MAILPIT_URL`, `SIG_TEST_SHOWCASE_URL` y `SIG_RESET_TEST_DATABASE_URL`, pasaron **88 de 88 en 29 archivos**. Se usaron bases distintas para operación, historia y reset. El driver pg avisa sobre consultas simultáneas en un cliente. Queda revisar la compatibilidad con pg 9. |
| Navegador | `npm start` y [aceptación](../scripts/aceptacion.mjs) contra `sig_browser_test` recién migrada y sembrada. Playwright 1.66.1 y Chromium portátil 158.0.1 externos al árbol. Vendedor, administrador y producción a 1360×900 y producción a 390×844. Sin excepciones de página en la corrida final. |

### Escenas y referencias de la matriz

| Clave | Fuente de prueba o inspección | Resultado y límite |
| --- | --- | --- |
| A | [Participación](../src/domain/participation.test.ts) y [API](../src/server/dashboard/participation.integration.test.ts) | 60, 20, 10 y Otros 10 pasan a 60, 20 y Otros 20. Se excluyen 500 anulados. La suma permanece en 100. |
| B | [Cobertura y salidas](../src/server/dashboard/participation.integration.test.ts) y [selector](../src/components/ui/Search.tsx) | Saldos 0, 5 y 6 con mínimo 5 dan 0, 100 y 120 %. Sin mínimo devuelve null. Con negativos habilitados se llegó a −2. Tras desactivarlos, una entrada llevó a −1. |
| C | [Comercio](../src/server/trade.integration.test.ts) y [clientes](../src/server/customers.ts) | Se probó consulta por código y mail, duplicados, operación, inactivación, historial, solicitud y aprobación. Auditor sin alta recibe 403. |
| D | [Búsqueda](../src/server/search.integration.test.ts) y [componente](../src/components/ui/Search.tsx) | 1002 registros de prueba con homónimos y un inactivo. Páginas estables, exacto primero y sin duplicados entre las primeras dos. El navegador probó teclas y respuesta demorada 650 ms. |
| E | [Rendimiento](../src/domain/yield.ts) y [lotes](../src/server/stock/yield.integration.test.ts) | Se consumieron 8 + 2 y 10 + 2 kg. Las estimaciones fueron 80 y 100 u. Costo de referencia 200 inalterado y pérdida analítica 400. |
| F | [Cierre](../src/server/stock/yield.integration.test.ts) | Al 5 % no se marcó y al 6 % sí. Se registraron 103, 94 y cero. En cancelación iniciada se descontó solo 1 kg perdido. Una rectificación de 100 a 90 devolvió 1 kg y retiró 10 u, con reversión posterior. |
| G | [Ciclo](../src/server/stock/production.ts), [prueba](../src/server/stock/yield.integration.test.ts) y navegador | Repetición de 94 propone 100. Inicio sin saldo rechazado. Dos cierres devuelven 200 y 409. Al retirar el insumo tras iniciar y desactivar negativos se preservó el lote abierto sin movimientos. Al reponer se pudo finalizar con el umbral original. |
| H | [Corrección](../src/server/accounting/correction.integration.test.ts) y [servicio](../src/server/accounting/operations.ts) | En servicio se inactivó la categoría dentro de una transacción para forzar fallo tras cambiar stock. Se mantuvieron 5 u, venta y caja 50, sin revisión. Dos correcciones simultáneas por HTTP dieron 200 y 409. Reintento 409. Stock 7, caja y venta 30. El agregado del gráfico bajó 20. Al anular quedaron 10 u y caja cero. En crédito, cobrado 25 sobre 30 deja 5 pendientes. Al reducir a 20 se devuelven 5. |
| I | [Configuración](../src/server/policy.integration.test.ts) y [Variables](../src/components/Variables.tsx) | Exportar global 10 y receta 15, modificar a 20 sin excepción y volver a importar recuperó A. Se rechazaron rol, versión, campo faltante, rango y receta inexistente. Reset y conflicto de revisión comprobados. |
| J | [Autorización](../src/server/policy.integration.test.ts) y [aprobación de lotes](../src/server/stock/yield.integration.test.ts) | Stock con edición comercial recibió 403 en Seguridad e importación. Al retirar edición recibió 403 al guardar. Producción no pudo aprobarse con el perfil inicial. |
| K | [Carga](../prisma/initial-data.ts), [reset](../prisma/reset.test.ts) y [showcase](../prisma/showcase.integration.test.ts) | Migraciones, datos, suite integrada y recorrido desde instalación limpia. |
| UI | [Script Chromium](../scripts/aceptacion.mjs) | Acentos, Tab, Escape, flechas, Enter, agotados, cambio de artículo, alta y cancelación de cliente, venta, corrección, compra, repetición, recarga, panel, Variables y merma en ancho móvil. |
| P | [Formulario](../src/components/contabilidad/OperationForm.tsx) y [pruebas de importes](../src/server/trade.integration.test.ts) | 1,005 × 1 = 1,01. Tres unidades por 100 conservan 100 aunque se muestre 33,33. Se probaron referencia cero, ausencia, cambio de catálogo y conservación del precio acordado. |
| R | [Reglas](reglas.md), [Seguridad](../src/server/security), [esquema](../prisma/schema.prisma) y [decisiones](../DECISIONS.md) | Inspección de código, clasificación, permisos, riesgos y límites de alcance. |
| V | [Panel](../src/components/dashboard/DashboardSections.tsx), [gráficos](../src/components/dashboard/Charts.tsx) y [fechas](../src/domain/operatingCalendar.ts) | Inspección de renderizado y calendario. [Regresión de consultas](../src/server/dashboard/dashboard.integration.test.ts). |

### Seguimiento en la base del navegador

En `sig_browser_test` se consultaron `movimiento_stock`, `movimiento_economico` y `correccion_venta` por operación después de ejecutar el script. Los identificadores son propios de esa corrida.

| Operación | Inventario | Caja y revisión |
| --- | --- | --- |
| #5 · chocolate | 94 → 91 u | +2750 tras reemplazar la sugerencia 3000 |
| #6 · devolución | 91 → 86 → 88 u | +50 y −20. Revisión 1 con 50 antes y 30 después |
| #7 · compra | 40 → 42,5 kg | −480 por 2,5 kg. Costo efectivo de 192/kg |
| Producción | 88 + 103 + 53 + 100 = 344 u. Insumo 42,5 − 10 − 5 − 12 = 15,5 kg | La merma incluida en los 12 kg no se descuenta de nuevo. |

En una corrida anterior, Chromium reveló que el formulario de corrección enviaba el valor vacío de un filtro de medios de pago. La API lo rechazó con 400. Se corrigió en `ea36583` y se volvió a recorrer el caso en una base limpia. La prueba de H comprueba la fuente HTTP de la gráfica. La inspección visual de cada porción tras una corrección sigue pendiente.

### Pasos, campos y garantías

Se cuentan botones de acción desde el listado de cada módulo, excluyendo navegación, búsqueda y edición de datos. No se cronometró el trabajo de una jornada. La comparación de Producción usó el frontend compilado de `9bf55cd` contra una API compatible de prueba y el nuevo recorrido con el mismo plan 50 y resultado 53. Los datos de la versión anterior en las demás filas provienen de inspección.

| Recorrido | Antes | Candidata y motivo |
| --- | --- | --- |
| Lotes | 6 acciones. Nuevo, guardar, validar, iniciar, abrir cierre, confirmar. | 3 acciones. Nuevo, iniciar, finalizar. El mismo detalle contiene el cierre. La transacción mantiene validación y comprobación de saldos. El borrador, la repetición y el permiso de aprobación son contextuales. |
| Consumo | Se debía abrir otro formulario y explicar desvíos. | Se sugieren cantidades y se muestra la salida. Declarar una pérdida identifica la base física. Reponer cambia consumo y estimación. El dato real editado conserva prioridad. |
| Venta y compra | Abrir y confirmar, más carga manual de cantidad y precio unitario. | Se mantienen dos acciones principales y un formulario. Cantidad inicial 1 y total sugerido. El operador interviene si acuerda otro precio o falta la referencia. La confirmación protege la escritura de stock y caja. |
| Cliente | Texto libre en cada venta. | Selección opcional, alta en contexto y advertencia de posibles duplicados. Aprobación separada para preservar identidad en ventas cerradas. |
| Corrección | Sin recorrido específico. | Desde la lista, abrir venta, corregir y confirmar. Motivo para auditoría, revisión automática contra reintentos y medio solo cuando se mueve caja. |
| Variables | Sin configuración comercial central. | Una vista con previsualización. Confirmación común para cambios críticos. La revisión evita pisar cambios de otra sesión. |

## Cómo interpretar los estados

**Prueba** identifica una comprobación ejecutada del criterio central. **Inspección** indica soporte encontrado en código o documentación con verificación interactiva pendiente. **Parcial** señala límites de cobertura o alcance. **Excluido** registra una exclusión expresa revisada. **Pendiente** requiere definición adicional. De 135 criterios hay 86 con prueba, 28 por inspección, 8 exclusiones, 11 parciales y 2 pendientes. Los códigos de evidencia remiten a las escenas y archivos de arriba. Los SHA son los cambios principales, complementados por `8509719`, `9a880fe`, `62ac91a`, `ea36583` y `f98c319`. Para la documentación se usa la revisión que contiene esta matriz.

## RF-01 · Paneles y visualización

| ID | Criterio y alcance | Estado | Evidencia | Cambio |
| --- | --- | --- | --- | --- |
| RF-01.1 | Ingresos iniciales en ARS y selector de cantidades por unidad. | Prueba | UI+V | `f6cdf84` |
| RF-01.2 | Participación significativa configurable desde 10 %, incluido el límite. | Prueba | A | `f6cdf84` |
| RF-01.3 | Conservar centavos al agrupar en Otros y contemplar listas vacías. | Prueba | A | `f6cdf84` |
| RF-01.4 | Otros ocupa un lugar solo si existe un residual. | Prueba | A | `f6cdf84` |
| RF-01.5 | Orden descendente estable y excedente acumulado en Otros. | Prueba | A | `f6cdf84` |
| RF-01.6 | Hoy, semana desde lunes, mes actual inicial, tres meses completos previos y rango inclusivo de Córdoba. | Prueba | B+V | `f6cdf84` |
| RF-01.7 | Ventas vigentes netas de correcciones y descuentos. Anuladas fuera de participación. | Prueba | A+H | `f6cdf84` |
| RF-01.8 | Priorizar críticos y ordenar por mayor o menor saldo. Valorización descartada por costos incompletos. | Inspección | B+V | `9a880fe` |
| RF-01.9 | Separar materias primas y productos terminados. | Inspección | V | `f6cdf84` |
| RF-01.10 | Cobertura porcentual sobre mínimo positivo. Evitar sumar magnitudes incompatibles. | Prueba | B | `69ae708` |
| RF-01.11 | Torta para reparto, barras con hasta cuatro principales, línea para evolución e indicadores de totales. | Inspección | V | `f6cdf84` |
| RF-01.12 | Etiqueta, valor, unidad y porcentaje aplicable. Pendiente comprobar foco y toque en cada tipo de gráfico. | Parcial | V | `f6cdf84` |
| RF-01.13 | Saldo agotado visible en críticos y productos sin actividad fuera del reparto de ventas. | Prueba | A+B | `f6cdf84` |
| RF-01.14 | Límite 10 modificable por usuario autorizado, incluso por encima de diez. | Prueba | A+I | `f6cdf84` |

## RF-02 · Clientes

| ID | Criterio y alcance | Estado | Evidencia | Cambio |
| --- | --- | --- | --- | --- |
| RF-02.1 | Identificación opcional con validación de la política vigente. | Prueba | B+C | `69f32f3` |
| RF-02.2 | Iniciar sin cliente seleccionado si se permite. | Prueba | UI | `69f32f3` |
| RF-02.3 | Vínculo nulo para venta anónima, sin persona ficticia. | Prueba | B+C | `69f32f3` |
| RF-02.4 | Datos comunes de Persona en Cliente, nombre obligatorio, contacto, vigencia, alta, código, DNI/CUIT, domicilio, observación y tres indicadores comerciales. | Inspección | C | `69f32f3` |
| RF-02.5 | Gestión independiente de consulta, creación, edición e inactivación. | Inspección | C | `69f32f3` |
| RF-02.6 | Crear o cancelar desde la venta conserva líneas. Seleccionar al cliente recién creado. | Prueba | UI | `69f32f3` |
| RF-02.7 | Documento normalizado único. Advertir coincidencia de nombre, teléfono o correo sin impedir homónimos. | Prueba | C | `69f32f3` |
| RF-02.8 | Historial por cliente con fechas, estado, importe y detalles. | Prueba | C | `69f32f3` |
| RF-02.9 | Inactivar y preservar vínculos con ventas. | Prueba | C | `69f32f3` |
| RF-02.10 | Cliente inactivo fuera de las ventas nuevas y disponible en consulta histórica. | Prueba | C | `69f32f3` |
| RF-02.11 | Solicitud con lectura de clientes. Aprobación auditada limitada a Auditor o Administrador habilitado. La corrección no puede reasignar. | Prueba | C+H | `0dc8ad0` |
| RF-02.12 | Uso comercial sin introducir tarifas o descuentos por cliente. | Excluido | C | `69f32f3` |
| RF-02.13 | Permisos independientes de lectura, alta, edición e inactivación controlados en servidor. | Prueba | C+J | `ad7b1e2` |
| RF-02.14 | Sin integración fiscal. | Excluido | R | `69f32f3` |

## RF-03 · Búsqueda

| ID | Criterio y alcance | Estado | Evidencia | Cambio |
| --- | --- | --- | --- | --- |
| RF-03.1 | Búsqueda comercial y filtros de operaciones y fechas. Proveedor es texto y las cuentas contables independientes no existen. Algunas colecciones se filtran localmente. | Parcial | D+R | `fb9fcc4` |
| RF-03.2 | Código, nombre, descripción y documento con o sin separadores. En listas locales los campos dependen de los datos disponibles. | Parcial | D+C | `562581c` |
| RF-03.3 | Búsqueda insensible a mayúsculas y acentos en PostgreSQL. | Prueba | D+C | `fb9fcc4` |
| RF-03.4 | Admitir fragmentos como «churr». | Prueba | UI+D | `fb9fcc4` |
| RF-03.5 | Limpieza y reinicio sin búsqueda difusa. | Prueba | UI+D | `fb9fcc4` |
| RF-03.6 | Ocultar inactivos en altas y conservar históricos. Pendiente revisar todas las listas auxiliares. | Parcial | C+D | `fb9fcc4` |
| RF-03.7 | Columnas de producto, insumo y cliente configurables por entidad. El alcance no incluye cuentas contables. | Parcial | D+I | `fb9fcc4` |
| RF-03.8 | Flechas, Enter, Escape y Tab sin confirmar al salir. | Prueba | UI | `fb9fcc4` |
| RF-03.9 | Prisma y páginas de 20 para selectores comerciales. Stock, Seguridad e historiales aún precargan colecciones. | Parcial | D | `fb9fcc4` |
| RF-03.10 | Selector común con carga, error, vacío y reintento. | Inspección | D | `fb9fcc4` |
| RF-03.11 | Creación en contexto para clientes autorizados. | Prueba | UI+C | `fb9fcc4` |
| RF-03.12 | Mensaje de lista vacía, limpieza y alta donde corresponde. | Inspección | D | `fb9fcc4` |
| RF-03.13 | Primero exactos, luego parciales, nombre normalizado y clave estable. | Prueba | D | `fb9fcc4` |
| RF-03.14 | Agotado visible y bloqueado en uso normal, aviso seleccionable hasta el mínimo y texto accesible junto al color. | Prueba | UI+B | `fb9fcc4` |

## RF-04 · Mermas

| ID | Criterio y alcance | Estado | Evidencia | Cambio |
| --- | --- | --- | --- | --- |
| RF-04.1 | Una sola pérdida declarada por lote, con etapa opcional. | Prueba | E+F | `474b79f` |
| RF-04.2 | Ajustar estimación si la pérdida reduce el insumo útil. La reposición completa recupera el plan. | Prueba | E | `474b79f` |
| RF-04.3 | Mostrar plan, estimación y resultado. Preservar resultado manual al recalcular. | Prueba | UI+E | `474b79f` |
| RF-04.4 | Reponer una pérdida agrega una sola salida por el consumo adicional. | Prueba | UI+E | `474b79f` |
| RF-04.5 | Conservar teóricos y editar reales con permiso. | Prueba | E | `474b79f` |
| RF-04.6 | Observaciones opcionales incluso cuando la merma excede el umbral. | Prueba | F | `474b79f` |
| RF-04.7 | Motivos opcionales editables bajo demanda, sin tipos obligatorios. | Inspección | I+E | `69ae708` |
| RF-04.8 | Cada nueva tanda comienza sin merma. | Prueba | UI+G | `474b79f` |
| RF-04.9 | Umbral configurable sin porcentaje supuesto. Comparar contra el plan en la misma unidad. | Prueba | E+I | `474b79f` |
| RF-04.10 | Superar estrictamente el umbral marca sin bloquear ni requerir autorización. | Prueba | F | `474b79f` |
| RF-04.11 | Costo de producto estable y consumo real conciliado. Pérdida analítica sin cuenta de pérdida inventada. | Prueba | E | `474b79f` |
| RF-04.12 | Proporción por rendimiento de receta. Para insumos indivisibles registrar el real y advertir falta de equivalencia. | Prueba | E | `474b79f` |
| RF-04.13 | Una merma global. Evitar imputar el desvío como otra pérdida. | Prueba | E | `474b79f` |
| RF-04.14 | Registrar tanda fallida con cero obtenido, consumo real y sin ingreso. | Prueba | F | `474b79f` |
| RF-04.15 | Resultado precargado editable, incluso superior a lo previsto. | Prueba | F+UI | `474b79f` |
| RF-04.16 | Rectificación autorizada con motivo, revisión histórica y movimientos por diferencia. | Prueba | F | `474b79f` |
| RF-04.17 | Descuento al cierre, una sola vez, sin duplicar insumo desperdiciado. | Prueba | E+G | `474b79f` |
| RF-04.18 | Historial de pérdidas por lote, fecha, producto, responsable y motivo. Filtros de cantidad, unidad y costo según acceso. Chromium encontró la pérdida de 2 kg con ARS 400 y descartó ARS 401. | Prueba | E+G+UI | `562581c` |
| RF-04.19 | Plan, rendimiento, consumo, desvíos y costo de referencia visibles según acceso. | Inspección | E+V | `474b79f` |
| RF-04.20 | Avisar desproporciones y permitir reposición o dato real. Estimación proporcional acotada a los rendimientos utilizables. | Inspección | E | `474b79f` |

## RF-05 · Producción

| ID | Criterio y alcance | Estado | Evidencia | Cambio |
| --- | --- | --- | --- | --- |
| RF-05.1 | Inicio directo sin exigir borrador. | Prueba | UI | `474b79f` |
| RF-05.2 | Sin temporizador obligatorio ni pausa entre jornadas. Duración habitual descriptiva. | Excluido | G | `474b79f` |
| RF-05.3 | Inicio y cierre, con recuperación de la producción iniciada tras recargar. | Prueba | UI+G | `474b79f` |
| RF-05.4 | Encargado habilitado inicia sin autorización previa por defecto. | Prueba | J+G | `474b79f` |
| RF-05.5 | Observaciones opcionales plegables. | Prueba | UI | `474b79f` |
| RF-05.6 | Finalizar integra la confirmación y el inicio no agrega un diálogo. | Prueba | UI | `f98c319` |
| RF-05.7 | Descontar consumo efectivo al cierre sin reservas previas. | Prueba | E+G | `474b79f` |
| RF-05.8 | Ingresar exclusivamente el resultado real positivo al finalizar. | Prueba | F | `474b79f` |
| RF-05.9 | Borrador opcional sin movimientos. | Inspección | G | `474b79f` |
| RF-05.10 | Cancelación iniciada registra pérdidas y consumos irrecuperables. | Prueba | F | `474b79f` |
| RF-05.11 | Resumen de producto, plan, resultado, merma, salidas y costo según acceso. | Inspección | UI+E | `474b79f` |
| RF-05.12 | Escalar automáticamente ingredientes al elegir receta y cantidad. | Prueba | UI+G | `474b79f` |
| RF-05.13 | Revisar disponibilidad al planificar, iniciar y cerrar ante cambios concurrentes. | Prueba | G | `474b79f` |
| RF-05.14 | Exponer faltantes, permitir modificar o reponer y aplicar la política vigente. | Prueba | G+B | `474b79f` |
| RF-05.15 | Flujo cotidiano de tres acciones desde Lotes. | Prueba | UI | `474b79f` |
| RF-05.16 | Sin modalidad avanzada paralela. | Excluido | UI | `474b79f` |
| RF-05.17 | Mostrar primero receta, cantidad y resultado. Opciones de merma, observación, reposición y aprobación según contexto. | Inspección | UI+A | `474b79f` |
| RF-05.18 | Repetir el plan de la última finalizada de la versión seleccionada, recalcular insumos y excluir pérdidas y consumos extra. | Prueba | UI+G | `f98c319` |
| RF-05.19 | Rectificar o anular con permisos y conservación de la historia. | Prueba | F | `474b79f` |
| RF-05.20 | Medición antes y después para lotes. Las cifras anteriores de venta y compra son de inspección. | Parcial | UI+R | `f98c319` |

## RF-06 · Políticas e invariantes

| ID | Criterio y alcance | Estado | Evidencia | Cambio |
| --- | --- | --- | --- | --- |
| RF-06.1 | Inventario previo de 21 familias con código, migraciones, seeds y pruebas. Exhaustividad semántica pendiente. | Parcial | R | `1f14075` |
| RF-06.2 | Valor, símbolos, ubicaciones, riesgos, alcance y decisión por familia. La indexación puede omitir dependencias indirectas. | Parcial | R | `1f14075` |
| RF-06.3 | Separar parámetros aprobados de propuestas pendientes de responsable funcional. | Inspección | R | `1f14075` |
| RF-06.4 | Políticas tipadas de negocio separadas de permisos, roles y garantías. | Prueba | I+J | `ad7b1e2` |
| RF-06.5 | Negativos desactivados de base. Egresos y venta respetan la política, reposición parcial permitida, sin valorización ficticia. | Prueba | B+G | `62ac91a` |
| RF-06.6 | Mínimo individual por producto e insumo. | Prueba | B | `ad7b1e2` |
| RF-06.7 | Mismo mínimo como origen efectivo del aviso inclusivo. | Prueba | B | `69ae708` |
| RF-06.8 | Venta anónima permitida de base y configurable. | Prueba | B | `69ae708` |
| RF-06.9 | La política fija los tres máximos y los permisos determinan cuál aplica. | Inspección | I+P | `ad7b1e2` |
| RF-06.10 | Corregir ventas con permiso y revisión, ajustar inventario, cobros, saldo y panel. Ver 6.23 y 6.24 para alcance contable. | Prueba | H+UI | `0dc8ad0` |
| RF-06.11 | Sin pérdida esperada precargada por receta. | Excluido | G | `474b79f` |
| RF-06.12 | Tolerancia de rendimiento independiente de pérdida física. Desvío informativo sin bloqueo. | Inspección | E+F | `474b79f` |
| RF-06.13 | Aprobación previa inicialmente desactivada con permiso distinto del inicio. | Prueba | G+J | `474b79f` |
| RF-06.14 | Sin justificación exigida por superar el umbral informativo. | Excluido | F | `474b79f` |
| RF-06.15 | Permiso de modificación de consumo en Seguridad y conservación de valores reales. | Inspección | E+J | `474b79f` |
| RF-06.16 | Sin aprobación previa de compras. | Excluido | R | `ad7b1e2` |
| RF-06.17 | Sin monto disparador de aprobación de compras. | Excluido | R | `ad7b1e2` |
| RF-06.18 | Límite inicial de diez categorías, también aplicado a producción. | Prueba | A+V | `9a880fe` |
| RF-06.19 | Participación mínima de 10 % inicialmente. | Prueba | A | `f6cdf84` |
| RF-06.20 | Mantener intentos fallidos en Seguridad y fuera del archivo de negocio. | Inspección | J+R | `ad7b1e2` |
| RF-06.21 | Mantener la caducidad de sesiones en Seguridad. | Inspección | J+R | `ad7b1e2` |
| RF-06.22 | Precisión contable fija en centavos, independiente de la representación. | Prueba | P | `69f32f3` |
| RF-06.23 | No existe cierre formal bloqueante ni reapertura. Preservadas las versiones mensuales de caja. | Pendiente | H+R | `0dc8ad0` |
| RF-06.24 | El sistema concilia caja. Para comprobar debe y haber faltan cuentas, contrapartidas y un modelo de partida doble. | Pendiente | H+R | `0dc8ad0` |
| RF-06.25 | Lectura, edición, importación, exportación y restauración con permisos separados. | Prueba | I+J | `ad7b1e2` |
| RF-06.26 | Variables agrupadas por dominio sin segundo administrador de permisos. | Inspección | I | `ad7b1e2` |
| RF-06.27 | Auditoría por clave y ámbito con valores, responsable, acción y momento. | Prueba | I | `ad7b1e2` |
| RF-06.28 | Preservar precio efectivo, tolerancias y costos históricos. | Prueba | G+P | `62ac91a` |
| RF-06.29 | Política global y excepciones por versión de receta. | Prueba | I | `ad7b1e2` |
| RF-06.30 | La excepción específica prevalece, puede valer cero y se elimina al volver a heredar. | Prueba | I | `ad7b1e2` |
| RF-06.31 | Validación compartida de tipo, rango, referencias y coherencia. | Prueba | I | `ad7b1e2` |
| RF-06.32 | Predeterminados documentados y tolerancias inicialmente sin fijar. | Inspección | I | `ad7b1e2` |
| RF-06.33 | Importar, exportar y restablecer el documento comercial completo con diferencias, bajas, revisión y validación atómica. | Prueba | I | `8509719` |
| RF-06.34 | Cambios para nuevas operaciones. Respetar condiciones iniciadas y comprobar permisos y disponibilidad al actuar. | Prueba | G+J | `62ac91a` |
| RF-06.35 | Escritura habitual mediante servicios autorizados y auditados. | Inspección | I+R | `ad7b1e2` |
| RF-06.36 | Descripciones plegables con efecto, límites y valor inicial. | Inspección | I | `ad7b1e2` |
| RF-06.37 | Confirmación única por conjunto de cambios críticos según impacto. | Prueba | I | `ad7b1e2` |
| RF-06.38 | Documento comercial tipado por dominio, con relaciones operativas preservadas en Prisma. | Inspección | I+R | `ad7b1e2` |

## RF-07 · Verificación y evolución

| ID | Criterio y alcance | Estado | Evidencia | Cambio |
| --- | --- | --- | --- | --- |
| RF-07.1 | Autorización dinámica y auditoría conservadas y ampliadas. | Prueba | J+H | `69ae708` |
| RF-07.2 | Migrar y recrear en base aislada desde cero. | Prueba | K | `ad7b1e2` |
| RF-07.3 | Cobertura por escenas y automatización transversal. Faltan pruebas independientes para ciertas variantes de pantalla y perfiles. | Parcial | A–K | `8509719` |
| RF-07.4 | Manual actualizado con secciones separadas y casos límite. | Inspección | R | `testing.md` |
| RF-07.5 | Cambios locales por unidad coherente con identificadores RF. | Inspección | R | `1f14075…562581c` |
| RF-07.6 | Mejoras contextuales verificadas sin cambiar el alcance fiscal. | Prueba | UI | `f98c319` |
| RF-07.7 | Inspección de arquitectura, dependencias, recorridos y diferencias con el relevamiento. | Inspección | R | `1f14075` |
| RF-07.8 | Seed con cliente recurrente, precios, distribución, merma, críticos y agotados. | Prueba | K | `bb17ec8` |
| RF-07.9 | Regresiones por bloque y pasada integrada con servicios. | Prueba | K+UI | `f98c319` |
| RF-07.10 | Matriz versionada de las decisiones aprobadas. Sustituye a los documentos temporales por indicación expresa. | Inspección | R | `aceptacion.md` |

## RF-08 · Precios y experiencia

| ID | Criterio y alcance | Estado | Evidencia | Cambio |
| --- | --- | --- | --- | --- |
| RF-08.1 | Precargar precio de venta o costo de compra vigente desde el catálogo y distinguir cero de ausencia. | Prueba | P+UI | `69f32f3` |
| RF-08.2 | Cantidad y total editable como datos principales. Conservar el importe exacto y derivar la referencia unitaria. | Prueba | P+UI | `69f32f3` |
| RF-08.3 | Mantener edición manual, restaurar sugerencia y descartar importes al sustituir el artículo. Sin alterar el catálogo. | Prueba | P+UI | `69f32f3` |
| RF-08.4 | Verificar 3000 a 2750, 500 a 480, 100 entre tres, permisos, cambios históricos, correcciones y tablero. | Prueba | P+H | `ea36583` |
| RF-08.5 | Sugerencias de proveedor, cantidades, totales, medio de devolución y resultado del lote. Queda pendiente una evaluación prolongada con operadores. | Parcial | UI+R | `f98c319` |
