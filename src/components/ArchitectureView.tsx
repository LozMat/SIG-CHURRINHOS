const modules = [
  ['Seguridad', 'Administrá usuarios y sesiones y consultá la auditoría según tu acceso. Los permisos directos se asignan a una cuenta. Los heredados provienen de sus roles y los roles incluidos en ellos. Ambos se reúnen en los permisos efectivos. Inactivar una cuenta cierra sus sesiones y conserva sus asignaciones e historial.'],
  ['Stock', 'Consultá materias primas, productos y movimientos. El saldo cambia con entradas, salidas y correcciones. Agotado indica saldo en cero. Bajo el mínimo indica saldo positivo menor al mínimo. Cerca del mínimo indica un saldo entre el mínimo y una vez y media ese valor. Los artículos inactivos conservan su historial.'],
  ['Producción', 'Cada lote conserva la versión de receta utilizada. Validar revisa insumos y puede confirmar o rechazar el lote. Iniciar vuelve a comprobar disponibilidad. El cierre descuenta consumo y merma de insumos, ingresa el producto apto y conserva la merma de producto en el lote. Los ajustes y anulaciones referencian los movimientos de origen.'],
  ['Contabilidad', 'Una compra inventariable confirmada incorpora stock y una venta confirmada lo descuenta. La caja registra lo pagado o cobrado, incluidos los parciales. Las anulaciones conservan la operación y crean asientos compensatorios. Una venta anulada devuelve stock cuando se registra la devolución del producto.'],
]

const indicators = [
  ['Período', 'Elegí un rango para comparar actividad en hora de Córdoba. Los movimientos de stock se agrupan por fecha operativa, los lotes por fecha prevista y la caja por fecha contable. Las existencias y alertas muestran el saldo actual.'],
  ['Barras y donas', 'Las barras comparan importes, cantidades de eventos o cantidades en la misma unidad. Las donas muestran la participación dentro del total indicado. Al consultar un punto del gráfico podés ver su valor.'],
  ['Resultado y saldo', 'El resultado de caja es ingresos menos egresos, con sus compensaciones. El saldo de caja acumulado suma los resultados hasta el fin del período. El total de ventas y compras corresponde al importe comercial, que puede estar pendiente de cobro o pago.'],
  ['Balances', 'Cada balance mensual conserva una versión con sus asientos de origen. La última versión queda desactualizada si se registran nuevos asientos en ese mes. El balance general suma las últimas versiones generadas en el intervalo e incorpora el patrimonio inicial configurado.'],
]

const layers = [
  ['Presentación', 'React muestra los módulos y consulta la API según los permisos del usuario.'],
  ['Aplicación y dominio', 'Express valida el acceso. Los servicios aplican las reglas de producción, stock y caja y coordinan las operaciones relacionadas.'],
  ['Persistencia y correo', 'Prisma guarda los registros en PostgreSQL. El correo entrega enlaces de invitación, verificación y restablecimiento.'],
]

const patterns = [
  ['Composite', 'Los usuarios heredan permisos de roles compuestos y pueden recibir permisos directos.'],
  ['Fábrica de movimientos', 'La fábrica construye el movimiento de inventario con el tipo, la dirección y el origen que corresponden.'],
  ['State', 'El lote controla las transiciones desde borrador hasta cierre, ajuste o anulación.'],
  ['Repository', 'El repositorio de stock registra el saldo anterior, la cantidad y el nuevo saldo junto con el movimiento.'],
  ['Unit of Work', 'Compras, ventas y cierres guardan juntos sus movimientos, saldos y eventos de auditoría.'],
  ['Strategy', 'El cálculo del descuento admite estrategias fijas y porcentuales. Se controla el importe y el límite autorizado sobre los productos.'],
]

const academicSections = [
  ['Primera devolución', 'G02 define el alcance en la página 9. El caso CORE de Producción empieza en la página 30, N01 presenta Seguridad en la 40 y N02 presenta Stock y Producción en la 48.'],
  ['Segunda devolución', 'En la edición 1.1, N03 presenta Contabilidad desde la página 60, N05 describe la arquitectura propuesta desde la 72 y el plan mínimo de pruebas está en la 74. El PDF de diagramas reúne los modelos de los módulos y del caso CORE.'],
]

export default function ArchitectureView() {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black text-slate-950">Más información</h1>
      <div className="grid gap-4 xl:grid-cols-2">
        <ArchitectureSection title="Módulos" entries={modules} />
        <ArchitectureSection title="Cómo leer los indicadores" entries={indicators} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <ArchitectureSection title="Arquitectura" entries={layers} />
        <ArchitectureSection title="Patrones aplicados" entries={patterns} />
      </div>
      <ArchitectureSection title="Referencias al documento de entrega" entries={academicSections} />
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
