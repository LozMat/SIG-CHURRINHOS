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

it("conserva textos y formatos históricos desconocidos o incompletos", () => {
  for (const raw of ["Cierre de sesión.", '{"area":', '{"otro":12}'])
    expect(auditDetail(raw).title).toBe(raw)
  expect(auditDetail("").title).toBe("—")
})
