import { showcaseProducts } from './showcase-data'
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

  const prices = [8500, 8200, 9600, 6400, 8000]
  const items = new Map<number, bigint>()
  const sampleDate = today()
  const stockDate = startOfOperatingDay(sampleDate)
  for (const item of baseline.items) {
    const row = await tx.itemInventariable.upsert({ where: { codigo: item.code }, update: {}, create: {
      codigo: item.code, nombre: item.name, descripcion: item.description, tipoItem: item.kind,
      idUnidadBase: units.get(item.unit.code)!, stockMinimo: item.minimumStock, costoReferencia: item.referenceCost,
      precioVenta: item instanceof FinishedProduct ? prices[item.id-10] : undefined,
      materiaPrima: item instanceof RawMaterial ? { create: { proveedorHabitual: item.habitualSupplier } } : undefined,
      producto: item instanceof FinishedProduct
        ? { create: { sabor: item.flavor, presentacion: 'kg', pesoUnitario: item.unitWeight } }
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
    codigo:'PT-DEMO',nombre:'Churrinho chocolate',tipoItem:'PRODUCTO_TERMINADO',idUnidadBase:units.get('kg')!,
    stockMinimo:0.5,precioVenta:10000,producto:{create:{sabor:'Chocolate',presentacion:'kg',pesoUnitario:0.1}}
  }})
  const demoFormula=await tx.receta.upsert({where:{idProducto_version:{idProducto:chocolate.idItem,version:1}},update:{},create:{
    idProducto:chocolate.idItem,version:1,rendimientoEsperado:10,idUnidadRendimiento:units.get('kg')!,fechaVigenciaDesde:stockDate,
    detalles:{create:{idMateriaPrima:material.idItem,cantidadRequerida:10,idUnidadMedida:units.get('kg')!}}
  }})
  if(!await tx.produccion.findUnique({where:{codigoLote:'LOT-DEMO-094'}})){
    const batch=await tx.produccion.create({data:{codigoLote:'LOT-DEMO-094',idProducto:chocolate.idItem,idReceta:demoFormula.idReceta,
      cantidadObjetivo:10,cantidadObtenida:0,fechaProduccion:stockDate,idUsuarioResponsable:adminId,estado:'BORRADOR'}})
    await validateBatch(tx,batch.idProduccion)
    await startBatch(tx,batch.idProduccion)
    await finishBatch(tx,adminId,batch.idProduccion,{obtainedUnits:9.4,productWaste:{quantity:0.6,reason:'Rotura'}})
    await writeAudit(tx,{actorId:adminId,module:'PRODUCCION',action:'CARGA_DEMO',entity:'Produccion',entityId:batch.idProduccion,ip:actor.ip,detail:batch.codigoLote})
  }
  // El código anterior describía el saldo inicial de una prueba, no el producto.
  const legacy = await tx.itemInventariable.findUnique({where:{codigo:'PT-AGOTADO'}})
  if (legacy?.nombre === 'Churrinho de limón') {
    await tx.itemInventariable.update({where:{idItem:legacy.idItem},data:{codigo:'PT-LIMON'}})
    await writeAudit(tx,{actorId:adminId,module:'STOCK',action:'CODIGO_DEMO',entity:'ItemInventariable',entityId:legacy.idItem,ip:actor.ip,detail:'PT-AGOTADO → PT-LIMON'})
  }
  const lemon = await tx.itemInventariable.upsert({where:{codigo:'PT-LIMON'},update:{},create:{
    codigo:'PT-LIMON',nombre:'Churrinho de limón',tipoItem:'PRODUCTO_TERMINADO',idUnidadBase:units.get('kg')!,
    stockMinimo:0.5,precioVenta:7900,producto:{create:{sabor:'Limón',presentacion:'kg',pesoUnitario:0.1}}
  }})
  // Nunca reponer un artículo ya consumido ni reemplazar un precio acordado (incluso cero).
  if (!await tx.movimientoStock.count({where:{idItem:lemon.idItem}})) {
    await postStock(tx,{actorId:adminId,itemId:lemon.idItem,kind:'STOCK_INICIAL',quantity:6,reason:'Existencia demo',at:stockDate})
  }
  const suggested = new Map(prices.map((price,index)=>[items.get(index+10)!,price]))
  suggested.set(chocolate.idItem,10000)
  suggested.set(lemon.idItem,7900)
  const historical = await tx.itemInventariable.findMany({
    where: { tipoItem:'PRODUCTO_TERMINADO', codigo:{startsWith:'HIST-'}, precioVenta:null },
    select: {idItem:true, codigo:true, nombre:true}
  })
  for(const item of historical){
    const product=showcaseProducts.find(p=>item.codigo.endsWith('-'+p.code) && item.nombre===p.name+' [Histórico]')
    if(product) suggested.set(item.idItem,product.price)
  }
  for(const [idItem,precioVenta] of suggested){
    const updated=await tx.itemInventariable.updateMany({where:{idItem,precioVenta:null},data:{precioVenta}})
    if(updated.count) await writeAudit(tx,{actorId:adminId,module:'STOCK',action:'PRECIO_DEMO',entity:'ItemInventariable',entityId:idItem,ip:actor.ip,detail:precioVenta+' ARS/kg'})
  }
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
  const customers = [customer]
  for (const [index,nombre] of ['Almacén del Parque','Café del Río','Kiosco Centro','Despensa del Sur'].entries()){
    const documento = String(30000002+index)
    const email = 'comercio'+(index+2)+'@example.test'
    const row = await tx.cliente.upsert({where:{documento},update:{},create:{
      nombre,documento,email,puntoVenta:true,revendedor:index%2===0,
    }})
    if(row.email!==email)throw new Error('Un documento de demostración ya pertenece a otro cliente.')
    customers.push(row)
  }
  // El primer cliente ya tiene DEMO-DISTRIBUCION en instalaciones anteriores.
  const extraSales = customers.flatMap((client,index) =>
    prices.flatMap((price,position) => index === 0 && position === 0 ? [] : [{
      type:'VENTA',customerId:client.id,reference:'DEMO-CLIENTE-'+index+'-'+position,
      paymentMethod:['EFECTIVO','TRANSFERENCIA','TARJETA'][(index+position)%3],
      lines:[{itemId:Number(items.get(10+position)),quantity:(index+1)/10,price}]
    }]))
  const extraPurchases = [2,3,4,5].map((id) => {
    const raw = baseline.items.find(item=>item.id===id) as RawMaterial
    return {type:'COMPRA',party:raw.habitualSupplier,reference:'DEMO-COMPRA-'+id,
      lines:[{itemId:Number(items.get(id)),quantity:id,price:raw.referenceCost}]}
  })
  const samples = [
    { type: 'COMPRA', party: 'Molinos Ríos', condition: 'CONTADO', reference: 'DEMO-COMPRA',
      lines: [{ itemId: Number(items.get(1)), quantity: 5, price: 1850, extras: 750 }] },
    { type:'VENTA', customerId:customer.id, condition:'CONTADO',reference:'DEMO-DISTRIBUCION',
      lines:[60,20,10,6,4].map((value,i)=>({itemId:Number(items.get(10+i)),quantity:1,total:value*1000})) },
    { type: 'VENTA', customerId:customer.id, condition: 'CREDITO', paid: 18000, reference: 'DEMO-VENTA',
      lines: [{ itemId: Number(items.get(10)), quantity: 3, price: 8500, extras: 0 }],
      discount: { type: 'PORCENTAJE', value: 5 }, shipping: { charged: 1500, cost: 1000 } },
    ...extraSales, ...extraPurchases,
    { type: 'EGRESO', categoryId: incidentals.id, amount: 3500, concept: 'Servicio de mantenimiento', frequency: 'MENSUAL', reference: 'DEMO-EGRESO' },
  ] as const
  let added = false
  for (const sample of samples) {
    if (!await tx.operacionContable.findFirst({ where: { comprobante: sample.reference }, select: { id: true } })) {
      const input = operationInput.parse({ date: sampleDate, paymentMethod: 'TRANSFERENCIA', ...sample })
      added = true
      const operation = await recordOperation(tx, actor, input)
      await writeAudit(tx, { module: 'CONTABILIDAD', action: 'CARGA_DEMO', entity: 'OperacionContable',
        entityId: operation.id, actorId: adminId, ip: actor.ip, detail: sample.reference })
    }
  }
  const period = sampleDate.slice(0, 7)
  if (added || !await tx.balanceMensual.findFirst({ where: { periodo: period } })) {
    await generateBalance(tx, period, adminId)
  }
}
