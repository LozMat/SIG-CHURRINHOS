# Arquitectura de SIG-Churrinhos

La aplicación sigue las capas del apartado N05 del diploma. React presenta formularios y consultas, Express recibe solicitudes y los servicios coordinan casos de uso, autorización y transacciones. Prisma mapea las relaciones y los decimales a PostgreSQL.

| Capa | Responsabilidad | Ubicación |
| --- | --- | --- |
| Presentación | Navegación, formularios, panel y adaptadores HTTP tipados | `src/components`, `src/application/*Api.ts` |
| Aplicación | Casos de uso de seguridad, producción y contabilidad | `src/server/security`, `src/server/stock`, `src/server/accounting` |
| Dominio | Usuarios, permisos, recetas, movimientos, lotes, descuentos y balances | `src/domain` |
| Infraestructura | Conexión, repositorio de stock, bitácora y correo | `src/server/prisma.ts`, `src/server/stock/repository.ts`, `src/server/security/audit.ts`, `src/server/security/mail.ts` |

## Patrones aplicados

- **Composite.** `RoleComposite` reúne permisos hoja y roles hijos. El servidor reconstruye el árbol efectivo a partir del usuario, sus roles activos y permisos directos.
- **Factory Method.** `StockMovementFactory` construye cargas iniciales, movimientos manuales, consumos, ingresos de lote, compras, ventas, mermas, ajustes y anulaciones.
- **State.** `ProductionBatch` valida transiciones. El cierre registra consumo real, merma incluida, producto apto y saldos, y falla en conjunto si falta inventario.
- **Facade y Repository.** Los módulos invocan servicios por HTTP. El repositorio de stock concentra las escrituras de existencias y vincula cada movimiento con su origen.
- **Unit of Work.** Prisma abre una transacción serializable para lotes, compras, ventas, ajustes y compensaciones. La operación, el saldo y el evento exitoso quedan confirmados juntos. El servicio reintenta los conflictos de serialización.
- **Strategy.** `Discount` aplica un importe fijo o porcentaje sobre el subtotal de productos. Ambos caminos usan el mismo límite efectivo de autorización.

## Persistencia

El esquema y la migración en `prisma/` conservan la clave de cada origen, receta, lote, usuario y asiento. PostgreSQL almacena cantidades con tres decimales y dinero con dos. Los eventos de auditoría son de solo anexado. Los períodos contables usan fechas civiles y la aplicación determina el día operativo con la zona de Córdoba.

El esquema agrupa compra, venta, ingreso y egreso en `OperacionContable` con su tipo y sus relaciones. Los detalles de compra y venta guardan cantidad y precio histórico. Envío y descuento son dependencias opcionales de venta. Los movimientos económicos registran cobros y pagos efectivos, y las compensaciones conservan la referencia al asiento original.

Cada versión del balance guarda los movimientos que generaron sus totales. Una operación retroactiva marca la última versión del mes como desactualizada hasta que se genere otra. La fórmula del balance general usa el patrimonio inicial más los ingresos menos los egresos de las últimas versiones de los meses seleccionados.

La comparación con las páginas y casos de uso del PDF está en [docs/verification.md](verification.md).
