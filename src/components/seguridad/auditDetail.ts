import {
  batchStateLabels,
  itemKindLabels,
  movementNames,
  operationLabels,
  operationStateLabels,
} from "../../domain/dashboard"
import { operatingTime } from "../../domain/operatingCalendar"
import { descriptions, fields } from "../../domain/policy"

const areas = {
  general: "Panel general",
  accounting: "Contabilidad",
  production: "Producción",
  stock: "Inventario",
}
const columns = {
  products: "Columnas de productos",
  materials: "Columnas de materias primas",
  clients: "Columnas de clientes",
}

function label(labels: Record<string, string>, key: string) {
  return Object.prototype.hasOwnProperty.call(labels, key) ? labels[key] : key
}

function date(day: string) {
  return day.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1")
}

function filter(key: string, value: string) {
  switch (key) {
    case "kind":
      return label(itemKindLabels, value)
    case "itemId":
      return "Artículo #" + value
    case "customerId":
      return "Cliente #" + value
    case "presentation":
      return "Presentación · " + value
    case "movement":
      return label(movementNames, value)
    case "operation":
      return label(operationLabels, value)
    case "batchState":
      return "Lote · " + label(batchStateLabels, value)
    case "status":
      return "Operaciones · " + label(operationStateLabels, value).toLowerCase()
    default:
      return key + " · " + value
  }
}

function policyValue(value: unknown): string {
  if (value === null) return "Sin valor"
  if (typeof value === "boolean") return value ? "Sí" : "No"
  if (Array.isArray(value))
    return value.map((v) => label(fields, String(v))).join(", ")
  return String(value)
}

const detailLabels = {
  from: "Desde", to: "Hasta", type: "Tipo", categoryId: "Categoría",
  operationId: "Operación", status: "Estado", paymentMethod: "Medio de pago",
  referenciaFiltrada: "Filtro por referencia", pagina: "Página", hastaEvento: "Hasta el evento",
  sesion: "Sesión", modulo: "Módulo", accion: "Acción", entidadId: "Registro",
  correlacion: "Correlación", versionesAnteriores: "Versiones anteriores",
}

function detailTag(key: string, value: unknown): string {
  const name = label(detailLabels, key)
  const title = name.charAt(0).toUpperCase() + name.slice(1)
  if (Array.isArray(value)) return title + " · " + value.map(policyValue).join(", ")
  if (value && typeof value === "object")
    return title + " · " + Object.entries(value).map(([k, v]) => detailTag(k, v)).join(", ")
  let text = policyValue(value)
  if (/^\d{4}-\d{2}-\d{2}T/.test(text) && Number.isFinite(Date.parse(text))) {
    text = operatingTime.format(new Date(text))
  } else if (/^\d{4}-\d{2}$/.test(text)) {
    text = text.split("-").reverse().join("/")
  } else if (/^[A-Z_]+$/.test(text) && ["type", "paymentMethod", "status", "estado", "movimiento"].includes(key)) {
    text = text.charAt(0) + text.slice(1).toLowerCase().replace(/_/g, " ")
  } else {
    text = date(text)
  }
  return title + " · " + text
}

export function auditDetail(raw: string) {
  const plain = {
    title: raw.trim() ? raw : "—",
    subtitle: "",
    tags: [] as string[],
  }
  if (!raw.trimStart().startsWith("{")) return plain
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw)
  } catch {
    return plain
  }
  const { area, from, to, history, itemLabel, ...filters } = data
  if (
    typeof area === "string" &&
    (history === "1" || (typeof from === "string" && typeof to === "string"))
  ) {
    return {
      title: label(areas, area),
      subtitle: typeof from === "string" && typeof to === "string"
        ? (from === to ? date(from) : date(from) + " al " + date(to))
        : "Histórico · Todas las fechas",
      tags: Object.entries(filters).map(([key, value]) =>
        key === "itemId" && typeof itemLabel === "string"
          ? itemLabel + " · #" + value
          : filter(key, String(value)),
      ),
    }
  }
  if (typeof data.registros === "number") {
    const { registros, referenciaFiltrada, ...criteria } = data
    return {
      title: registros === 1 ? "1 registro" : registros + " registros",
      subtitle: "",
      tags: [
        ...Object.entries(criteria).map(([key, value]) => detailTag(key, value)),
        ...(referenciaFiltrada ? ["Con filtro por referencia"] : []),
      ],
    }
  }
  if (typeof data.busqueda === "boolean") {
    return {
      title: data.busqueda ? "Búsqueda en el listado" : "Filtros del listado",
      subtitle: "",
      tags: Object.entries(data)
        .filter(([key, value]) => key !== "busqueda" && value !== "" && value !== false)
        .map(([key, value]) => detailTag(key, value)),
    }
  }
  const { key, before, after, critical } = data
  if (typeof key === "string" && "before" in data && "after" in data) {
    return {
      title:
        descriptions[(key as keyof typeof descriptions)]?.[1] ??
        label(columns, key),
      subtitle: policyValue(before) + " → " + policyValue(after),
      tags: critical ? ["Cambio crítico"] : [],
    }
  }
  const entries = Object.entries(data)
  if (!entries.length) return { ...plain, title: "Sin filtros" }
  return {
    title: entries.every(([key]) => key === "from" || key === "to") ? "Período consultado" : "Detalle",
    subtitle: "",
    tags: entries.map(([key, value]) => detailTag(key, value)),
  }
}
