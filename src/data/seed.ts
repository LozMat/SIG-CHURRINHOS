import { InMemoryDatabase } from '../application/database'
import { DemoPasswordHashStrategy, Permission, RoleComposite, User } from '../domain/security'
import {
  FinishedProduct,
  RawMaterial,
  RecipeDetail,
  RecipeVersion,
  StockExistence,
  StockMovementFactory,
  UnitOfMeasure,
} from '../domain/stock'

export function createSeedDatabase() {
  const db = new InMemoryDatabase()
  const hasher = new DemoPasswordHashStrategy()

  const permissions = {
    segUsuariosVer: new Permission(1, 'SEG_USUARIOS_VER', 'Ver usuarios', 'SEGURIDAD', 'Consultar usuarios y estados.'),
    segUsuariosGestionar: new Permission(2, 'SEG_USUARIOS_GESTIONAR', 'Gestionar usuarios', 'SEGURIDAD', 'Alta, edición, bloqueo y desbloqueo.'),
    segRolesGestionar: new Permission(3, 'SEG_ROLES_GESTIONAR', 'Gestionar roles y permisos', 'SEGURIDAD', 'Administrar matriz de autorización.'),
    segAuditoriaVer: new Permission(4, 'SEG_AUDITORIA_VER', 'Consultar auditoría', 'SEGURIDAD', 'Revisar eventos y accesos.'),
    stkItemsVer: new Permission(5, 'STK_ITEMS_VER', 'Consultar stock', 'STOCK', 'Ver existencias, mínimos y alertas.'),
    stkItemsGestionar: new Permission(6, 'STK_ITEMS_GESTIONAR', 'Gestionar items', 'STOCK', 'Crear y mantener materias primas y productos.'),
    stkMovimientosRegistrar: new Permission(7, 'STK_MOVIMIENTOS_REGISTRAR', 'Registrar movimientos', 'STOCK', 'Confirmar entradas, salidas y mermas.'),
    stkAjustesRegistrar: new Permission(8, 'STK_AJUSTES_REGISTRAR', 'Registrar ajustes', 'STOCK', 'Corregir saldos sin borrar historial.'),
    stkTrazabilidadVer: new Permission(9, 'STK_TRAZABILIDAD_VER', 'Consultar trazabilidad', 'STOCK', 'Ver origen y saldo de movimientos.'),
    prdRecetasGestionar: new Permission(10, 'PRD_RECETAS_GESTIONAR', 'Gestionar recetas', 'PRODUCCION', 'Versionar recetas de producción.'),
    prdLotesGestionar: new Permission(11, 'PRD_LOTES_GESTIONAR', 'Gestionar producción por lote', 'PRODUCCION', 'Validar y finalizar lotes.'),
    conBalancesVer: new Permission(12, 'CON_BALANCES_VER', 'Consultar balances', 'CONTABILIDAD', 'Permiso reservado para iteración contable.'),
  }

  const stockRole = new RoleComposite(1, 'Responsable de Stock', 'Opera catálogo, stock inicial, movimientos, mermas y trazabilidad.')
    .add(permissions.stkItemsVer)
    .add(permissions.stkItemsGestionar)
    .add(permissions.stkMovimientosRegistrar)
    .add(permissions.stkAjustesRegistrar)
    .add(permissions.stkTrazabilidadVer)

  const productionRole = new RoleComposite(2, 'Responsable de Producción', 'Gestiona recetas y producción por lote con validación de stock.')
    .add(permissions.stkItemsVer)
    .add(permissions.stkTrazabilidadVer)
    .add(permissions.prdRecetasGestionar)
    .add(permissions.prdLotesGestionar)

  const auditorRole = new RoleComposite(3, 'Auditor', 'Consulta auditoría y trazabilidad sin modificar configuraciones.')
    .add(permissions.segUsuariosVer)
    .add(permissions.segAuditoriaVer)
    .add(permissions.stkItemsVer)
    .add(permissions.stkTrazabilidadVer)

  const accountingRole = new RoleComposite(4, 'Contable', 'Rol definido para la segunda instancia contable.')
    .add(permissions.conBalancesVer)

  const adminRole = new RoleComposite(5, 'Administrador', 'Rol raíz compuesto para administrar la primera instancia completa.')
    .add(stockRole)
    .add(productionRole)
    .add(auditorRole)
    .add(accountingRole)
    .add(permissions.segUsuariosGestionar)
    .add(permissions.segRolesGestionar)

  db.permissions = Object.values(permissions)
  db.roles = [adminRole, stockRole, productionRole, auditorRole, accountingRole]
  const demoPasswordHash = hasher.hash('123')

  db.users = [
    new User(1, 'Administración SIG', 'admin@sig.local', 'admin', demoPasswordHash, 'ACTIVO', [adminRole], [], 0, null, new Date('2026-07-07T09:14:00-03:00')),
    new User(2, 'Micaela Stock', 'stock@sig.local', 'stock', demoPasswordHash, 'ACTIVO', [stockRole], [], 0, null, new Date('2026-07-07T08:52:00-03:00')),
    new User(3, 'Bruno Producción', 'produccion@sig.local', 'produccion', demoPasswordHash, 'ACTIVO', [productionRole], [], 0, null, new Date('2026-07-06T17:30:00-03:00')),
    new User(4, 'Rocío Auditoría', 'auditor@sig.local', 'auditor', demoPasswordHash, 'ACTIVO', [auditorRole], [], 0, null, new Date('2026-07-05T11:00:00-03:00')),
    new User(5, 'Contabilidad Planificada', 'contable@sig.local', 'contable', demoPasswordHash, 'ACTIVO', [accountingRole], [], 0, null, null),
  ]

  const unitKg = new UnitOfMeasure(1, 'kg', 'Kilogramo', true)
  const unitL = new UnitOfMeasure(2, 'l', 'Litro', true)
  const unitDozen = new UnitOfMeasure(3, 'docena', 'Docena', true)
  const unitUnit = new UnitOfMeasure(4, 'u', 'Unidad', false)
  db.units = [unitKg, unitL, unitDozen, unitUnit]

  db.items = [
    new RawMaterial(1, 'MP-001', 'Harina 0000', 'Materia prima base para masa.', unitKg, 20, 1850, true, 'Molinos Ríos'),
    new RawMaterial(2, 'MP-002', 'Azúcar común', 'Endulzante de receta base.', unitKg, 15, 2100, true, 'Distribuidora Norte'),
    new RawMaterial(3, 'MP-003', 'Aceite girasol', 'Materia grasa para fritura y mezcla medida en kg.', unitKg, 10, 3200, true, 'Aceitera Sur'),
    new RawMaterial(4, 'MP-004', 'Huevos', 'Huevos frescos normalizados a kg.', unitKg, 8, 2800, true, 'Granja Central'),
    new RawMaterial(5, 'MP-005', 'Dulce de leche repostero', 'Relleno principal.', unitKg, 10, 4500, true, 'Lácteos del Centro'),
    new RawMaterial(6, 'MP-006', 'Palitos de bambú', 'Insumo de presentación por unidad.', unitUnit, 100, 85, true, 'Packaging Rosario'),
    new RawMaterial(7, 'MP-007', 'Crema de avellanas', 'Relleno tipo Nutella.', unitKg, 8, 6200, true, 'Distribuidora Dulce'),
    new RawMaterial(8, 'MP-008', 'Pasta de pistacho', 'Relleno sabor pistacho.', unitKg, 5, 9400, true, 'Sabores Premium'),
    new RawMaterial(9, 'MP-009', 'Crema pastelera', 'Relleno pastelero preparado.', unitKg, 8, 3900, true, 'Pastelería Mayorista'),
    new FinishedProduct(10, 'PT-001', 'Churrinho Nutella', 'Producto terminado precocido y congelado.', unitKg, 40, 0, true, 'Nutella', 'Bolsa por kg', 1),
    new FinishedProduct(11, 'PT-002', 'Churrinho dulce de leche', 'Producto terminado precocido y congelado.', unitKg, 40, 0, true, 'Dulce de leche', 'Bolsa por kg', 1),
    new FinishedProduct(12, 'PT-003', 'Churrinho pistacho', 'Producto terminado precocido y congelado.', unitKg, 30, 0, true, 'Pistacho', 'Bolsa por kg', 1),
    new FinishedProduct(13, 'PT-004', 'Churrinho solo masa', 'Producto terminado sin relleno.', unitKg, 40, 0, true, 'Solo masa', 'Bolsa por kg', 1),
    new FinishedProduct(14, 'PT-005', 'Churrinho pastelera', 'Producto terminado precocido y congelado.', unitKg, 35, 0, true, 'Pastelera', 'Bolsa por kg', 1),
  ]

  seedInitialStock(db)
  db.recipes = [
    new RecipeVersion(
      1,
      10,
      1,
      12,
      'kg',
      new Date('2026-07-01T00:00:00-03:00'),
      null,
      true,
      [
        new RecipeDetail(1, 5, 'kg'),
        new RecipeDetail(2, 1.2, 'kg'),
        new RecipeDetail(3, 0.8, 'kg'),
        new RecipeDetail(4, 2, 'kg'),
        new RecipeDetail(7, 3, 'kg'),
      ],
    ),
    new RecipeVersion(
      2,
      11,
      1,
      12,
      'kg',
      new Date('2026-07-01T00:00:00-03:00'),
      null,
      true,
      [
        new RecipeDetail(1, 4.8, 'kg'),
        new RecipeDetail(2, 1.4, 'kg'),
        new RecipeDetail(3, 0.8, 'kg'),
        new RecipeDetail(4, 2, 'kg'),
        new RecipeDetail(5, 3, 'kg'),
      ],
    ),
    new RecipeVersion(
      3,
      12,
      1,
      12,
      'kg',
      new Date('2026-07-01T00:00:00-03:00'),
      null,
      true,
      [
        new RecipeDetail(1, 4.8, 'kg'),
        new RecipeDetail(2, 1.1, 'kg'),
        new RecipeDetail(3, 0.8, 'kg'),
        new RecipeDetail(4, 2, 'kg'),
        new RecipeDetail(8, 2.4, 'kg'),
      ],
    ),
    new RecipeVersion(
      4,
      13,
      1,
      12,
      'kg',
      new Date('2026-07-01T00:00:00-03:00'),
      null,
      true,
      [
        new RecipeDetail(1, 5.2, 'kg'),
        new RecipeDetail(2, 1, 'kg'),
        new RecipeDetail(3, 0.7, 'kg'),
        new RecipeDetail(4, 2, 'kg'),
      ],
    ),
    new RecipeVersion(
      5,
      14,
      1,
      12,
      'kg',
      new Date('2026-07-01T00:00:00-03:00'),
      null,
      true,
      [
        new RecipeDetail(1, 5, 'kg'),
        new RecipeDetail(2, 1.2, 'kg'),
        new RecipeDetail(3, 0.8, 'kg'),
        new RecipeDetail(4, 2, 'kg'),
        new RecipeDetail(9, 3, 'kg'),
      ],
    ),
  ]

  return db
}

function seedInitialStock(db: InMemoryDatabase) {
  const factory = new StockMovementFactory()
  const initialStockByItem = new Map<number, number>([
    [1, 48],
    [2, 12],
    [3, 30],
    [4, 5],
    [5, 8],
    [6, 220],
    [7, 10],
    [8, 6],
    [9, 9],
    [10, 3.6],
    [11, 6.7],
    [12, 5.32],
    [13, 11.1],
    [14, 9.62],
  ])

  db.items.forEach((item) => {
    const quantity = initialStockByItem.get(item.id) ?? 0
    const existence = new StockExistence(db.nextId('existence'), item.id, 0, item.minimumStock, new Date('2026-07-01T08:00:00-03:00'))
    const movement = factory.createInitial({
      id: db.nextId('movement'),
      itemId: item.id,
      userId: 2,
      occurredAt: new Date('2026-07-01T08:00:00-03:00'),
      quantity,
      unitCode: item.unit.code,
      reason: 'Carga inicial relevada',
    })
    existence.apply(movement, movement.occurredAt)
    movement.withBalances(0, existence.currentStock)
    db.existences.push(existence)
    db.movements.push(movement)
  })
}
