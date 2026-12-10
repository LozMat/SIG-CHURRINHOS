const layers = [
  ['Presentación', 'React muestra los módulos, captura los formularios y consulta la API.'],
  ['Aplicación', 'Los servicios de Express validan permisos y coordinan casos de uso y transacciones.'],
  ['Dominio', 'Los objetos representan usuarios, roles, movimientos, recetas, lotes, descuentos y balances.'],
  ['Infraestructura', 'Prisma persiste las relaciones en PostgreSQL. SMTP entrega enlaces de verificación y recuperación.'],
]

const patterns = [
  ['Composite', 'Los usuarios heredan permisos de roles compuestos y pueden recibir permisos directos.'],
  ['Factory Method', 'La fábrica crea los movimientos y fija su tipo, dirección y origen.'],
  ['State', 'El lote controla las transiciones desde borrador hasta cierre, ajuste o anulación.'],
  ['Repository', 'El repositorio de stock registra el saldo anterior, la cantidad y el nuevo saldo junto con el movimiento.'],
  ['Unit of Work', 'Compras, ventas y cierres guardan juntos sus movimientos, saldos y eventos de auditoría.'],
  ['Strategy', 'Los descuentos fijos y porcentuales comparten las validaciones de subtotal y autorización.'],
]

const diagramChecks = [
  ['Seguridad · pp. 21, 24, 28 y 40', 'Las credenciales se validan antes de crear la sesión. Los auditores consultan sesiones, operaciones y rechazos registrados.'],
  ['Stock y producción · pp. 23, 26–27, 29, 32–33 y 48', 'La receta versionada guía la validación de stock y el consumo del lote. Los ajustes y las anulaciones conservan el vínculo con el movimiento original.'],
  ['Contabilidad · pp. 22, 25 y 61', 'Las compras y ventas componen sus detalles y se vinculan con stock y caja. El balance general consolida los balances mensuales y el patrimonio inicial.'],
]

export default function ArchitectureView() {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black text-slate-950">Arquitectura</h1>
      <div className="grid gap-4 xl:grid-cols-2">
        <ArchitectureSection title="Capas" entries={layers} />
        <ArchitectureSection title="Patrones aplicados" entries={patterns} />
      </div>
      <ArchitectureSection title="Diagramas del documento de entrega" entries={diagramChecks} />
    </div>
  )
}

function ArchitectureSection({ title, entries }: { title: string; entries: string[][] }) {
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-base font-bold text-slate-950">{title}</h2>
      <dl className="divide-y divide-slate-200">
        {entries.map(([name, detail]) => (
          <div className="py-3" key={name}>
            <dt className="font-semibold text-slate-900">{name}</dt>
            <dd className="mt-1 text-sm leading-6 text-slate-600">{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
