import { Component, Fragment, type ReactNode } from 'react'

type Props = { children: ReactNode; label: string; retry?: () => void }

export default class ViewBoundary extends Component<Props> {
  state = { failed: false, attempt: 0, reloadOnly: false }

  static getDerivedStateFromError(error: unknown) {
    return {
      failed: true,
      reloadOnly:
        error instanceof Error && /dynamic.*import|import.*module|module script|chunk/i.test(error.message),
    }
  }

  render() {
    if (!this.state.failed) return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>
    return (
      <section role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        <strong>No se pudo mostrar {this.props.label}.</strong>
        <p>Falló la carga o la presentación de los datos. Revisá la conexión y volvé a intentar.</p>
        <div className="mt-2 flex gap-4 font-semibold underline">
          {!this.state.reloadOnly && (
            <button
              type="button"
              onClick={() => {
                this.props.retry?.()
                this.setState({ failed: false, attempt: this.state.attempt + 1 })
              }}
            >
              Reintentar
            </button>
          )}
          <button type="button" onClick={() => window.location.reload()}>
            Recargar aplicación
          </button>
        </div>
      </section>
    )
  }
}
