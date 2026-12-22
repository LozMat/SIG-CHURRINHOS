import { expect, it } from "vitest"
import { auditDetail } from "./auditDetail"

it("presenta los filtros del panel sin confundir operaciones con lotes ni desplazar fechas", () => {
  const detail = auditDetail(
    JSON.stringify({
      area: "general",
      from: "2026-12-01",
      to: "2026-12-22",
      kind: "MATERIA_PRIMA",
      batchState: "ANULADO",
      status: "ANULADA",
    }),
  )
  expect(detail).toEqual({
    title: "Panel general",
    subtitle: "01/12/2026 al 22/12/2026",
    tags: ["Materia prima", "Lote · Anulado", "Operaciones · anuladas"],
  })
})

it("identifica el cambio crítico y conserva el sentido de los valores", () => {
  expect(
    auditDetail(
      '{"key":"approval","before":false,"after":true,"critical":true}',
    ),
  ).toEqual({
    title: "Aprobación previa",
    subtitle: "No → Sí",
    tags: ["Cambio crítico"],
  })
})

it("conserva textos y datos incompletos", () => {
  for (const raw of ["Cierre de sesión.", '{"area":'])
    expect(auditDetail(raw).title).toBe(raw)
  expect(auditDetail("").title).toBe("—")
})

it("presenta los detalles históricos de operaciones y caja", () => {
  expect(auditDetail('{"registros":268}').title).toBe("268 registros")
  expect(auditDetail('{"referenciaFiltrada":false,"registros":335}')).toEqual({
    title: "335 registros", subtitle: "", tags: [],
  })
  expect(auditDetail('{"registros":0}').title).toBe("0 registros")
  expect(auditDetail('{"from":"2026-12-01","type":"INGRESO","referenciaFiltrada":true,"registros":1}')).toEqual({
    title: "1 registro", subtitle: "",
    tags: ["Desde · 01/12/2026", "Tipo · Ingreso", "Con filtro por referencia"],
  })
})

it("interpreta balances y otros detalles estructurados", () => {
  expect(auditDetail("{}").title).toBe("Sin filtros")
  expect(auditDetail('{"from":"2026-12"}').tags).toEqual(["Desde · 12/2026"])
  expect(auditDetail('{"otro":12}').tags).toEqual(["Otro · 12"])
})

it("identifica el producto filtrado por nombre, código, tipo e ID", () => {
  const filters = { area: "general", history: "1", itemId: 52, kind: "PRODUCTO_TERMINADO" }
  expect(auditDetail(JSON.stringify(filters)).tags).toContain("Artículo #52")
  const detail = auditDetail(JSON.stringify({ ...filters, itemLabel: "Churrinho chocolate · PT-DEMO" }))
  expect(detail.tags).toEqual(["Churrinho chocolate · PT-DEMO · #52", "Producto terminado"])
})
