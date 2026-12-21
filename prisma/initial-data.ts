import { startOfOperatingDay } from '../src/domain/operatingCalendar'
import type { Prisma } from '@prisma/client'
import { createSeedDatabase } from '../src/data/seed'
import { FinishedProduct, RawMaterial } from '../src/domain/stock'
import { recordOperation } from '../src/server/accounting/operations'
import { generateBalance } from '../src/server/accounting/reports'
import { operationInput } from '../src/server/accounting/validation'
import { today } from '../src/server/http'
import { writeAudit } from '../src/server/security/audit'
import type { Actor } from '../src/server/security/auth'
import { seedSecurity } from '../src/server/security/seed'
import { finishBatch, getRecipe, preview, startBatch, validateBatch } from '../src/server/stock/production'
import { postStock } from '../src/server/stock/repository'

const catalog = [
  ['COMPRA', 'Compras', 'EGRESO'], ['VENTA', 'Ventas', 'INGRESO'], ['ENVIO', 'Costos de envío', 'EGRESO'], ['ENVIO_COBRADO', 'Envíos cobrados', 'INGRESO'],
  ['SERVICIOS', 'Servicios', 'EGRESO'], ['ALQUILER', 'Alquiler', 'EGRESO'], ['INTERES_PAGADO', 'Interés pagado', 'EGRESO'],
  ['INTERES_GANADO', 'Interés ganado', 'INGRESO'], ['OTRO_INGRESO', 'Otros ingresos', 'INGRESO'], ['OTRO_EGRESO', 'Otros egresos', 'EGRESO'],
] as const

export async function seedInitialData(tx: Prisma.TransactionClient, demo: boolean) {
  const adminId = demo
    ? (await seedSecurity(tx, { demo: true })).admin
    : (await seedSecurity(tx, { demo: false, adminEmail: process.env.SEED_ADMIN_EMAIL ?? '',
      adminUsername: process.env.SEED_ADMIN_USERNAME, adminPassword: process.env.SEED_ADMIN_PASSWORD ?? '',
      adminName: process.env.SEED_ADMIN_NAME })).admin
  const baseline = createSeedDatabase()
  const admin = await tx.usuario.findUniqueOrThrow({ where: { idUsuario: adminId } })
  const actor: Actor = { id: adminId, sessionId: 0n, ip: '127.0.0.1', user: {
    mustChangePassword: admin.claveTemporal, id: Number(adminId), name: admin.nombre, email: admin.email, username: admin.nombreUsuario, status: admin.estado, roles: ['Administrador'],
    roleAssignments: [], directPermissions: [], effectivePermissions: ['CLI_VER','CON_COMPRAS_REGISTRAR', 'CON_VENTAS_REGISTRAR',
      'CON_MOVIMIENTOS_REGISTRAR', 'CON_DESCUENTOS_AUTORIZAR'], failedAttempts: 0, lockedUntil: null, lastAccessAt: null, emailVerifiedAt: admin.emailVerificadoEn,
  } }

  // Las claves naturales permiten repetir la carga inicial sin duplicar recetas ni movimientos.
  for (const [codigo, nombre, tipo] of catalog) {
    await tx.categoriaMovimiento.upsert({ where: { codigo }, create: { codigo, nombre, tipo }, update: {} })
  }
  const units = new Map<string, number>()
  for (const unit of baseline.units) {
    const row = await tx.unidadMedida.upsert({ where: { codigo: unit.code }, update: {},
      create: { codigo: unit.code, nombre: unit.name, permiteDecimal: unit.allowsDecimals } })
    units.set(unit.code, row.idUnidadMedida)
  }
  if (!demo) return

  const items = new Map<number, bigint>()
  const sampleDate = today()
  const stockDate = startOfOperatingDay(sampleDate)
  for (const item of baseline.items) {
    const row = await tx.itemInventariable.upsert({ where: { codigo: item.code }, update: {}, create: {
      codigo: item.code, nombre: item.name, descripcion: item.description, tipoItem: item.kind,
      idUnidadBase: units.get(item.unit.code)!, stockMinimo: item.minimumStock, costoReferencia: item.referenceCost,
      precioVenta: item instanceof FinishedProduct ? [8500,8200,9600,6400,8000][item.id-10] : undefined,
      materiaPrima: item instanceof RawMaterial ? { create: { proveedorHabitual: item.habitualSupplier } } : undefined,
      producto: item instanceof FinishedProduct
        ? { create: { sabor: item.flavor, presentacion: item.presentation, pesoUnitario: item.unitWeight } }
        : undefined,
    } })
    items.set(item.id, row.idItem)
    const opening = baseline.movements.find((movement) => movement.itemId === item.id && movement.kind === 'STOCK_INICIAL')
    if (opening && !await tx.movimientoStock.count({ where: { idItem: row.idItem } })) {
      await postStock(tx, { actorId: adminId, itemId: row.idItem, kind: 'STOCK_INICIAL', quantity: opening.quantity,
        reason: opening.reason, at: stockDate })
    }
  }
  for (const recipe of baseline.recipes) {
    const idProducto = items.get(recipe.productId)!
    await tx.receta.upsert({ where: { idProducto_version: { idProducto, version: recipe.version } }, update: {}, create: {
      idProducto, version: recipe.version, rendimientoEsperado: recipe.expectedYield, idUnidadRendimiento: units.get(recipe.unitCode)!,
      fechaVigenciaDesde: recipe.validFrom, detalles: { createMany: { data: recipe.details.map((line) => ({
        idMateriaPrima: items.get(line.itemId)!, cantidadRequerida: line.quantity, idUnidadMedida: units.get(line.unitCode)!,
      })) } },
    } })
  }
  const customer=await tx.cliente.upsert({where:{documento:'30000001'},update:{},create:{
    nombre:'Comercio de muestra',documento:'30000001',email:'ventas@example.test',puntoVenta:true,
  }})
  const material=await tx.itemInventariable.upsert({where:{codigo:'MP-DEMO'},update:{},create:{
    codigo:'MP-DEMO',nombre:'Azúcar para cobertura',tipoItem:'MATERIA_PRIMA',idUnidadBase:units.get('kg')!,
    stockMinimo:5,costoReferencia:200,materiaPrima:{create:{proveedorHabitual:'Molinos Ríos'}}
  }})
  if(!await tx.movimientoStock.count({where:{idItem:material.idItem}}))await postStock(tx,{
    actorId:adminId,itemId:material.idItem,kind:'STOCK_INICIAL',quantity:50,reason:'Existencia demo',at:stockDate,
  })
  const chocolate=await tx.itemInventariable.upsert({where:{codigo:'PT-DEMO'},update:{},create:{
    codigo:'PT-DEMO',nombre:'Churrinho chocolate',tipoItem:'PRODUCTO_TERMINADO',idUnidadBase:units.get('u')!,
    stockMinimo:5,precioVenta:1000,producto:{create:{sabor:'Chocolate',presentacion:'Unidad',pesoUnitario:0.1}}
  }})
  const demoFormula=await tx.receta.upsert({where:{idProducto_version:{idProducto:chocolate.idItem,version:1}},update:{},create:{
    idProducto:chocolate.idItem,version:1,rendimientoEsperado:100,idUnidadRendimiento:units.get('u')!,fechaVigenciaDesde:stockDate,
    detalles:{create:{idMateriaPrima:material.idItem,cantidadRequerida:10,idUnidadMedida:units.get('kg')!}}
  }})
  if(!await tx.produccion.findUnique({where:{codigoLote:'LOT-DEMO-094'}})){
    const batch=await tx.produccion.create({data:{codigoLote:'LOT-DEMO-094',idProducto:chocolate.idItem,idReceta:demoFormula.idReceta,
      cantidadObjetivo:100,cantidadObtenida:0,fechaProduccion:stockDate,idUsuarioResponsable:adminId,estado:'BORRADOR'}})
    await validateBatch(tx,batch.idProduccion)
    await startBatch(tx,batch.idProduccion)
    await finishBatch(tx,adminId,batch.idProduccion,{obtainedUnits:94,productWaste:{quantity:6,reason:'Rotura'}})
    await writeAudit(tx,{actorId:adminId,module:'PRODUCCION',action:'CARGA_DEMO',entity:'Produccion',entityId:batch.idProduccion,ip:actor.ip,detail:batch.codigoLote})
  }
  await tx.itemInventariable.upsert({where:{codigo:'PT-AGOTADO'},update:{},create:{
    codigo:'PT-AGOTADO',nombre:'Churrinho de limón',tipoItem:'PRODUCTO_TERMINADO',idUnidadBase:units.get('u')!,
    stockMinimo:5,producto:{create:{sabor:'Limón',presentacion:'Unidad',pesoUnitario:0.1}}
  }})
  const demoBatchCode = 'LOT-DEMO-001'
  const firstProduct = items.get(10)!
  const demoRecipe = await tx.receta.findFirst({ where: { idProducto: firstProduct, activa: true } })
  if (demoRecipe && !await tx.produccion.findUnique({ where: { codigoLote: demoBatchCode } })) {
    const recipe = await getRecipe(tx, demoRecipe.idReceta)
    const target = 12
    if (recipe.producto.item.activo && preview(recipe, target).every((line) => line.available)) {
      const lote = await tx.produccion.create({ data: {
        codigoLote: demoBatchCode, idProducto: firstProduct, idReceta: demoRecipe.idReceta, idUsuarioResponsable: adminId,
        cantidadObjetivo: target, cantidadObtenida: 0, fechaProduccion: stockDate, estado: 'BORRADOR',
        observaciones: 'Lote de demostración.',
      } })
      await validateBatch(tx, lote.idProduccion)
      await startBatch(tx, lote.idProduccion)
      await finishBatch(tx, adminId, lote.idProduccion, { obtainedUnits: target })
      await writeAudit(tx, { module: 'PRODUCCION', action: 'CARGA_DEMO', entity: 'Produccion',
        entityId: lote.idProduccion, actorId: adminId, ip: actor.ip, detail: demoBatchCode })
    }
  }
  await tx.configuracionContable.upsert({ where: { id: 1 }, create: { id: 1, patrimonio: 150000 }, update: {} })
  const incidentals = await tx.categoriaMovimiento.findUniqueOrThrow({ where: { codigo: 'SERVICIOS' } })
  const samples = [
    { type: 'COMPRA', party: 'Molinos Ríos', condition: 'CONTADO', reference: 'DEMO-COMPRA',
      lines: [{ itemId: Number(items.get(1)), quantity: 5, price: 1850, extras: 750 }] },
    { type:'VENTA', customerId:customer.id, condition:'CONTADO',reference:'DEMO-DISTRIBUCION',
      lines:[60,20,10,6,4].map((value,i)=>({itemId:Number(items.get(10+i)),quantity:1,total:value*1000})) },
    { type: 'VENTA', customerId:customer.id, condition: 'CREDITO', paid: 18000, reference: 'DEMO-VENTA',
      lines: [{ itemId: Number(items.get(10)), quantity: 3, price: 8500, extras: 0 }],
      discount: { type: 'PORCENTAJE', value: 5 }, shipping: { charged: 1500, cost: 1000 } },
    { type: 'EGRESO', categoryId: incidentals.id, amount: 3500, concept: 'Servicio de mantenimiento', frequency: 'MENSUAL', reference: 'DEMO-EGRESO' },
  ] as const
  for (const sample of samples) {
    if (!await tx.operacionContable.findFirst({ where: { comprobante: sample.reference }, select: { id: true } })) {
      const input = operationInput.parse({ date: sampleDate, paymentMethod: 'TRANSFERENCIA', ...sample })
      const operation = await recordOperation(tx, actor, input)
      await writeAudit(tx, { module: 'CONTABILIDAD', action: 'CARGA_DEMO', entity: 'OperacionContable',
        entityId: operation.id, actorId: adminId, ip: actor.ip, detail: sample.reference })
    }
  }
  const period = sampleDate.slice(0, 7)
  if (!await tx.balanceMensual.findFirst({ where: { periodo: period } })) {
    await generateBalance(tx, period, adminId)
  }
}
