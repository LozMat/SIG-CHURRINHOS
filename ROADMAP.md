# Hoja de ruta

Hoja de ruta revisada para la defensa de diciembre de 2026. Cada tarea tiene evidencia y criterio de cierre en el [backlog](TODO.md).

## Punto de partida comprobado

La [evolución RF-A02](docs/segunda-evolucion.md) amplía los recorridos de seguridad, auditoría, análisis y servicios locales. El [registro de progreso](TODO.md) separa los resultados de Podman de la validación pendiente en Docker.

El [registro de la candidata](docs/aceptacion.md) actualiza la etapa 2 con regresiones de caja, stock y lotes. Siguen abiertos el tratamiento de regalos, la paginación de historiales y las definiciones de cierre contable.

| Entrega del alcance G02 | Estado observado |
| --- | --- |
| Primera · Seguridad, Stock y Producción | Los tres módulos tienen SPA, rutas y persistencia implementadas. Las regresiones de la revisión de defensa cubren administración de cuentas, correo, auditoría y permisos de lectura de lotes. |
| Segunda · Contabilidad | Están los flujos de compra, venta, caja y balances, con movimientos de stock vinculados e indicadores. La carga histórica automatiza escenarios integrados en PostgreSQL. |

El árbol declara la versión `2.0.0`. La evidencia de revisiones anteriores se conserva junto con los casos manuales y las pruebas actuales. [Alcance G02](src/imports/SIG_Churrinhos.pdf#page=9) · [Verificación](ARCHITECTURE.md#evidencia-de-verificación) · [Pruebas vigentes](testing.md)

## Secuencia propuesta

| Etapa | Resultado esperado | Tareas |
| --- | --- | --- |
| 1. Cerrar requisitos académicos prioritarios | Los reportes exigidos exportan PDF y XLSX con filtros visibles. Las grillas combinan filtro, orden y paginación. La edición final incorpora los anexos y evidencia de aceptación requeridos. | T16–T19 |
| 2. Completar regresiones y casos reproducidos | La aceptación incluye navegador y la API verifica rollback y concurrencia. El formulario contable coincide con el servidor al centavo. La planilla concilia una donación anulada y la estimación de indivisibles aplica la regla acordada. | T01, T03–T05 |
| 3. Cerrar los criterios operativos | Trazabilidad, permisos, unidades, lotes y balances siguen los criterios acordados con el negocio. Los reenvíos y fallos parciales tienen un resultado recuperable. | T06–T10, T12 |
| 4. Consolidar y preparar la operación | Se miden las consultas con datos representativos. Los contratos activos y los seeds son mantenibles de forma independiente del PMV en memoria. El despliegue, la restauración y la verificación se pueden repetir. | T13–T15 |

## Decisiones que condicionan el alcance

- Para Stock y Producción, ratificar conversiones adicionales, fechas retroactivas y necesidad de reservas. Eso define qué partes de T05, T07 y T08 se implementan.
- Para Contabilidad, acordar cómo tratar un balance desactualizado, si hacen falta rangos parciales de mes y qué automatización de vencimientos se necesita. Eso define T09.
- Para roles, acordar quién puede corregir lotes, cobrar ventas por cada vía y consultar costos o proveedores. Eso completa la matriz de T06.
- Para operación, acordar volumen objetivo, ambiente y frecuencia de respaldo antes de medir y fijar criterios de despliegue. Eso define T13 y T15.

G02 deja fuera clientes avanzados, facturación fiscal, partida doble legal e impuestos, multidepósito, logística avanzada, aplicación nativa y modo totalmente offline, banca y comercio electrónico público. Cualquier ampliación de ese alcance requiere una decisión de producto. [PDF local, G02](src/imports/SIG_Churrinhos.pdf#page=9)
