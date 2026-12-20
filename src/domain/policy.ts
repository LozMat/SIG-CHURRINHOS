import { z } from 'zod'

const percent = z.number().min(0).max(100)
const columns = <T extends string>(fields: [T, ...T[]]) =>
  z
    .array(z.enum(fields))
    .min(1)
    .refine((values) => new Set(values).size === values.length, 'Hay columnas repetidas.')
export const policySchema = z
  .strictObject({
    version: z.literal(1),
    negative: z.boolean(),
    anonymous: z.boolean(),
    seller: percent,
    manager: percent,
    authorized: percent,
    approval: z.boolean(),
    waste: percent.nullable(),
    reasons: z
      .array(z.string().trim().min(1).max(80))
      .refine((items) => new Set(items).size === items.length, 'Hay motivos repetidos.')
      .default(['Derrame', 'Preparación', 'Mal estado', 'Cocción', 'Defecto', 'Rotura', 'Otros']),
    deviation: z.number().nonnegative().nullable(),
    recipes: z.record(z.string().regex(/^[1-9]\d{0,15}$/), percent),
    limit: z.number().int().positive().safe(),
    share: percent,
    products: columns(['name', 'code', 'price', 'stock', 'unit']),
    materials: columns(['name', 'code', 'unit', 'stock', 'price']),
    clients: columns(['name', 'code', 'email', 'phone', 'document']),
  })
  .refine(
    (p) => p.seller <= p.manager && p.manager <= p.authorized,
    'Revisá el orden de los tres límites de descuento.',
  )
export type Policy = z.infer<typeof policySchema>
export const defaults: Policy = {
  version: 1,
  negative: false,
  anonymous: true,
  seller: 5,
  manager: 15,
  authorized: 100,
  approval: false,
  waste: null,
  reasons: ['Derrame', 'Preparación', 'Mal estado', 'Cocción', 'Defecto', 'Rotura', 'Otros'],
  deviation: null,
  recipes: {},
  limit: 10,
  share: 10,
  products: ['name', 'code', 'price', 'stock', 'unit'],
  materials: ['name', 'code', 'unit', 'stock', 'price'],
  clients: ['name', 'code', 'email'],
}
export const descriptions = {
  negative: [
    'Stock',
    'Permitir salidas con saldo negativo',
    'Habilita excepciones de inventario para operadores autorizados.',
  ],
  anonymous: [
    'Ventas',
    'Permitir cliente sin registrar',
    'Si se desactiva, cada venta requiere un cliente activo.',
  ],
  seller: ['Ventas', 'Descuento de vendedor (%)', 'Máximo sobre productos para ventas.'],
  manager: ['Ventas', 'Descuento de gestión (%)', 'Máximo con registro de caja.'],
  authorized: ['Ventas', 'Descuento autorizado (%)', 'Máximo con autorización especial.'],
  approval: ['Producción', 'Aprobación previa', 'Exige una aprobación antes de iniciar cada lote.'],
  waste: [
    'Producción',
    'Merma extraordinaria (%)',
    'Sobre el plan del producto o del insumo perdido. Vacío desactiva la marca.',
  ],
  deviation: [
    'Producción',
    'Desvío de rendimiento (%)',
    'Diferencia absoluta respecto a la estimación. Vacío desactiva la marca.',
  ],
  limit: ['Panel', 'Categorías visibles', 'Cantidad máxima, incluido Otros.'],
  share: ['Panel', 'Participación mínima (%)', 'Incluye productos que igualan el límite.'],
} as const
export const keys = Object.keys(descriptions) as (keyof typeof descriptions)[]
export const critical = ['negative', 'approval', 'seller', 'manager', 'authorized', 'anonymous']
export const fields = {
  name: 'Nombre',
  code: 'Código',
  price: 'Precio',
  stock: 'Disponible',
  unit: 'Unidad',
  email: 'Correo',
  phone: 'Teléfono',
  document: 'DNI/CUIT',
}
export function differences(a: Policy, b: Policy) {
  const changes: {
    key: string
    before: unknown
    after: unknown
    critical: boolean
  }[] = []
  function add(key: string, before: unknown, after: unknown) {
    if (JSON.stringify(before) !== JSON.stringify(after))
      changes.push({ key, before, after, critical: critical.includes(key) })
  }
  for (const key of Object.keys(defaults) as (keyof Policy)[])
    if (key !== 'recipes' && key !== 'reasons') add(key, a[key], b[key])
  for (let i = 0; i < Math.max(a.reasons.length, b.reasons.length); i++)
    add('Motivo ' + (i + 1), a.reasons[i] ?? null, b.reasons[i] ?? null)
  for (const id of new Set([...Object.keys(a.recipes), ...Object.keys(b.recipes)]))
    add('Receta #' + id, a.recipes[id] ?? 'Heredado', b.recipes[id] ?? 'Heredado')
  return changes
}
