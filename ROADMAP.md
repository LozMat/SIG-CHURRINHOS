# Hoja de ruta

Propuesta del 10 de diciembre de 2026. La prioridad y la secuencia son sugerencias de esta revisión. Cada tarea tiene evidencia y criterio de cierre en [TODO.md](TODO.md).

## Punto de partida comprobado

| Entrega del alcance G02 | Estado observado |
| --- | --- |
| Primera · Seguridad, Stock y Producción | Los tres módulos tienen SPA, rutas y persistencia implementadas. La aceptación histórica reporta el recorrido por lote y los casos de seguridad y stock. |
| Segunda · Contabilidad | Están los flujos de compra, venta, caja y balances, con movimientos de stock vinculados y resúmenes en el panel. La aceptación histórica reporta casos HTTP y de navegador. |

El árbol declara la versión `2.0.0`. Esta revisión ejecutó tipos, pruebas unitarias, compilación del cliente y validación del esquema. La aceptación de ambas entregas sobre una instalación actual queda pendiente de ejecución. [Alcance G02 del PDF](src/imports/SIG_Churrinhos.pdf#page=9) · [Evidencia actual](ARCHITECTURE.md#evidencia-de-verificación) · [Aceptación histórica](docs/verification.md)

## Secuencia propuesta

| Etapa | Resultado esperado | Tareas |
| --- | --- | --- |
| 1. Hacer reproducible la línea base | La instalación sobre una base de prueba, la aceptación HTTP con PostgreSQL y correo, y un recorrido de navegador producen resultados repetibles. El plan se identifica por casos de uso de la edición local del PDF. | T01, T11 |
| 2. Resolver los casos reproducidos | El perfil de solo lectura de lotes accede a su pantalla. El formulario contable coincide con el servidor al centavo. La planilla concilia una donación anulada. La estimación de indivisibles usa una regla acordada y verificada. | T02–T05 |
| 3. Cerrar los flujos de operación | Trazabilidad, permisos, unidades, lotes y balances siguen los criterios acordados con el negocio. Los reenvíos y fallos parciales tienen un resultado recuperable. | T06–T10, T12 |
| 4. Consolidar y preparar la operación | Las consultas cumplen el presupuesto medido con datos representativos. Los contratos activos y los seeds se pueden mantener independientemente del PMV en memoria. El despliegue, la restauración y la verificación se pueden repetir. | T13–T15 |

El próximo cambio propuesto es **T01**, empezando por una migración limpia y una prueba HTTP que confirme que una operación rechazada revierte saldos y registros. Los defectos reproducidos se pueden corregir en cambios independientes con sus pruebas específicas mientras se amplía la cobertura de integración.

## Decisiones que condicionan el alcance

- Para Stock y Producción, acordar unidad y redondeo, tratamiento de borradores, tolerancias y mermas, fechas retroactivas y necesidad de reservas. Eso define qué partes de T05, T07 y T08 se implementan.
- Para Contabilidad, acordar cómo tratar un balance desactualizado, si hacen falta rangos parciales de mes y qué automatización de vencimientos se necesita. Eso define T09.
- Para roles, acordar quién puede corregir lotes, cobrar ventas por cada vía y consultar costos o proveedores. Eso define la matriz de T02 y T06.
- Para operación, acordar volumen objetivo, ambiente y frecuencia de respaldo antes de medir y fijar criterios de despliegue. Eso define T13 y T15.

G02 deja fuera clientes avanzados, facturación fiscal, partida doble legal e impuestos, multidepósito, logística avanzada, aplicación nativa y modo totalmente offline, banca y comercio electrónico público. Cualquier ampliación de ese alcance requiere una decisión de producto. [PDF local, G02](src/imports/SIG_Churrinhos.pdf#page=9)
