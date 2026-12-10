import { DomainError } from './errors'

export type ItemKind = 'MATERIA_PRIMA' | 'PRODUCTO_TERMINADO'
export type MovementDirection = 'ENTRADA' | 'SALIDA'
export type MovementKind =
  | 'STOCK_INICIAL'
  | 'ENTRADA_MANUAL'
  | 'SALIDA_MANUAL'
  | 'MERMA'
  | 'PRODUCCION_CONSUMO'
  | 'PRODUCCION_INGRESO'
  | 'AJUSTE'
  | 'COMPRA_INGRESO'
  | 'VENTA_SALIDA'
  | 'ANULACION'
export type ProductionStateName =
  | 'BORRADOR'
  | 'VALIDANDO_STOCK'
  | 'RECHAZADO'
  | 'CONFIRMADO'
  | 'EN_PRODUCCION'
  | 'CON_MERMA'
  | 'FINALIZADO'
  | 'AJUSTADO'
  | 'ANULADO'

export class UnitOfMeasure {
  constructor(
    public readonly id: number,
    public readonly code: string,
    public readonly name: string,
    public readonly allowsDecimals: boolean,
  ) {}

  clone() {
    return new UnitOfMeasure(this.id, this.code, this.name, this.allowsDecimals)
  }
}

export abstract class InventoriableItem {
  protected constructor(
    public readonly id: number,
    public readonly code: string,
    public name: string,
    public description: string,
    public readonly unit: UnitOfMeasure,
    public minimumStock: number,
    public referenceCost: number,
    public active: boolean,
    public readonly kind: ItemKind,
  ) {}

  isBelowMinimum(currentStock: number) {
    return currentStock <= this.minimumStock
  }

  abstract clone(unit?: UnitOfMeasure): InventoriableItem
}

export class RawMaterial extends InventoriableItem {
  constructor(
    id: number,
    code: string,
    name: string,
    description: string,
    unit: UnitOfMeasure,
    minimumStock: number,
    referenceCost: number,
    active: boolean,
    public habitualSupplier: string,
  ) {
    super(id, code, name, description, unit, minimumStock, referenceCost, active, 'MATERIA_PRIMA')
  }

  clone(unit = this.unit) {
    return new RawMaterial(
      this.id,
      this.code,
      this.name,
      this.description,
      unit,
      this.minimumStock,
      this.referenceCost,
      this.active,
      this.habitualSupplier,
    )
  }
}

export class FinishedProduct extends InventoriableItem {
  constructor(
    id: number,
    code: string,
    name: string,
    description: string,
    unit: UnitOfMeasure,
    minimumStock: number,
    referenceCost: number,
    active: boolean,
    public flavor: string,
    public presentation: string,
    public unitWeight: number,
  ) {
    super(id, code, name, description, unit, minimumStock, referenceCost, active, 'PRODUCTO_TERMINADO')
    if (unitWeight <= 0) throw new DomainError('PESO_INVALIDO', 'El peso unitario debe ser mayor que cero.')
  }

  clone(unit = this.unit) {
    return new FinishedProduct(
      this.id,
      this.code,
      this.name,
      this.description,
      unit,
      this.minimumStock,
      this.referenceCost,
      this.active,
      this.flavor,
      this.presentation,
      this.unitWeight,
    )
  }
}

export class StockExistence {
  constructor(
    public readonly id: number,
    public readonly itemId: number,
    public currentStock: number,
    public readonly minimumStock: number,
    public updatedAt: Date,
  ) {}

  apply(movement: StockMovement, at: Date) {
    const nextStock = Number((this.currentStock + movement.signedQuantity()).toFixed(3))
    if (nextStock < 0) {
      throw new DomainError('STOCK_NEGATIVO', 'La operación fue rechazada porque generaría stock negativo.')
    }
    this.currentStock = nextStock
    this.updatedAt = at
  }

  clone() {
    return new StockExistence(this.id, this.itemId, this.currentStock, this.minimumStock, new Date(this.updatedAt))
  }
}

export class StockMovement {
  public previousBalance: number | null = null
  public nextBalance: number | null = null

  constructor(
    public readonly id: number,
    public readonly itemId: number,
    public readonly userId: number,
    public readonly occurredAt: Date,
    public readonly kind: MovementKind,
    public readonly direction: MovementDirection,
    public readonly quantity: number,
    public readonly unitCode: string,
    public readonly reason: string,
    public readonly originType: string | null,
    public readonly originId: number | null,
    public readonly relatedMovementId: number | null = null,
  ) {
    if (quantity <= 0) throw new DomainError('CANTIDAD_INVALIDA', 'La cantidad debe ser mayor que cero.')
    if ((kind === 'MERMA' || kind === 'AJUSTE') && reason.trim().length === 0) {
      throw new DomainError('MOTIVO_REQUERIDO', 'El motivo es obligatorio para mermas y ajustes.')
    }
  }

  signedQuantity() {
    return this.direction === 'ENTRADA' ? this.quantity : -this.quantity
  }

  withBalances(previousBalance: number, nextBalance: number) {
    this.previousBalance = previousBalance
    this.nextBalance = nextBalance
    return this
  }

  clone() {
    const movement = new StockMovement(
      this.id,
      this.itemId,
      this.userId,
      new Date(this.occurredAt),
      this.kind,
      this.direction,
      this.quantity,
      this.unitCode,
      this.reason,
      this.originType,
      this.originId,
      this.relatedMovementId,
    )
    movement.previousBalance = this.previousBalance
    movement.nextBalance = this.nextBalance
    return movement
  }
}

export class StockMovementFactory {
  createInitial(params: MovementParams) {
    return this.create({ ...params, kind: 'STOCK_INICIAL', direction: 'ENTRADA', originType: 'CargaInicial' })
  }

  createManualEntry(params: MovementParams) {
    return this.create({ ...params, kind: 'ENTRADA_MANUAL', direction: 'ENTRADA', originType: 'Manual' })
  }

  createManualExit(params: MovementParams) {
    return this.create({ ...params, kind: 'SALIDA_MANUAL', direction: 'SALIDA', originType: 'Manual' })
  }

  createWaste(params: MovementParams) {
    return this.create({ ...params, kind: 'MERMA', direction: 'SALIDA', originType: params.originType ?? 'Merma' })
  }

  createProductionConsumption(params: MovementParams) {
    return this.create({ ...params, kind: 'PRODUCCION_CONSUMO', direction: 'SALIDA', originType: 'Produccion' })
  }

  createProductionOutput(params: MovementParams) {
    return this.create({ ...params, kind: 'PRODUCCION_INGRESO', direction: 'ENTRADA', originType: 'Produccion' })
  }

  createAdjustment(params: MovementParams, direction: MovementDirection) {
    return this.create({ ...params, kind: 'AJUSTE', direction, originType: params.originType ?? 'Ajuste' })
  }

  createPurchase(params: MovementParams) {
    return this.create({ ...params, kind: 'COMPRA_INGRESO', direction: 'ENTRADA', originType: 'Compra' })
  }

  createSale(params: MovementParams) {
    return this.create({ ...params, kind: 'VENTA_SALIDA', direction: 'SALIDA', originType: 'Venta' })
  }

  createReversal(params: MovementParams, direction: MovementDirection) {
    return this.create({ ...params, kind: 'ANULACION', direction, originType: params.originType ?? 'Anulación' })
  }

  private create(params: MovementParams & { kind: MovementKind; direction: MovementDirection }) {
    return new StockMovement(
      params.id,
      params.itemId,
      params.userId,
      params.occurredAt,
      params.kind,
      params.direction,
      params.quantity,
      params.unitCode,
      params.reason,
      params.originType ?? null,
      params.originId ?? null,
      params.relatedMovementId ?? null,
    )
  }
}

export interface MovementParams {
  id: number
  itemId: number
  userId: number
  occurredAt: Date
  quantity: number
  unitCode: string
  reason: string
  originType?: string | null
  originId?: number | null
  relatedMovementId?: number | null
}

export class RecipeDetail {
  constructor(
    public readonly itemId: number,
    public readonly quantity: number,
    public readonly unitCode: string,
  ) {
    if (quantity <= 0) throw new DomainError('RECETA_CANTIDAD_INVALIDA', 'Cada insumo de receta debe ser mayor que cero.')
  }

  clone() {
    return new RecipeDetail(this.itemId, this.quantity, this.unitCode)
  }
}

export class RecipeVersion {
  constructor(
    public readonly id: number,
    public readonly productId: number,
    public readonly version: number,
    public readonly expectedYield: number,
    public readonly unitCode: string,
    public readonly validFrom: Date,
    public readonly validTo: Date | null,
    public readonly active: boolean,
    public readonly details: RecipeDetail[],
  ) {
    if (expectedYield <= 0) throw new DomainError('RENDIMIENTO_INVALIDO', 'El rendimiento de receta debe ser mayor que cero.')
    if (details.length === 0) throw new DomainError('RECETA_SIN_DETALLE', 'La receta debe contener al menos un insumo.')
  }

  calculateFor(targetUnits: number) {
    if (targetUnits <= 0) throw new DomainError('OBJETIVO_INVALIDO', 'La cantidad objetivo debe ser mayor que cero.')
    const factor = targetUnits / this.expectedYield
    return this.details.map((detail) => ({
      itemId: detail.itemId,
      quantity: Number((detail.quantity * factor).toFixed(3)),
      unitCode: detail.unitCode,
    }))
  }

  clone() {
    return new RecipeVersion(
      this.id,
      this.productId,
      this.version,
      this.expectedYield,
      this.unitCode,
      new Date(this.validFrom),
      this.validTo ? new Date(this.validTo) : null,
      this.active,
      this.details.map((detail) => detail.clone()),
    )
  }
}

abstract class ProductionState {
  abstract readonly name: ProductionStateName
  protected abstract readonly nextStates: ProductionStateName[]

  canMoveTo(next: ProductionStateName) {
    return this.nextStates.includes(next)
  }
}

class DraftState extends ProductionState {
  readonly name = 'BORRADOR' as const
  protected readonly nextStates: ProductionStateName[] = ['VALIDANDO_STOCK']
}

class ValidatingStockState extends ProductionState {
  readonly name = 'VALIDANDO_STOCK' as const
  protected readonly nextStates: ProductionStateName[] = ['CONFIRMADO', 'RECHAZADO']
}

class RejectedState extends ProductionState {
  readonly name = 'RECHAZADO' as const
  protected readonly nextStates: ProductionStateName[] = ['BORRADOR']
}

class ConfirmedState extends ProductionState {
  readonly name = 'CONFIRMADO' as const
  protected readonly nextStates: ProductionStateName[] = ['EN_PRODUCCION']
}

class InProductionState extends ProductionState {
  readonly name = 'EN_PRODUCCION' as const
  protected readonly nextStates: ProductionStateName[] = ['CON_MERMA', 'FINALIZADO']
}

class WithWasteState extends ProductionState {
  readonly name = 'CON_MERMA' as const
  protected readonly nextStates: ProductionStateName[] = ['FINALIZADO']
}

class FinishedState extends ProductionState {
  readonly name = 'FINALIZADO' as const
  protected readonly nextStates: ProductionStateName[] = ['AJUSTADO', 'ANULADO']
}

class AdjustedState extends ProductionState {
  readonly name = 'AJUSTADO' as const
  protected readonly nextStates: ProductionStateName[] = ['AJUSTADO', 'ANULADO']
}

class CancelledState extends ProductionState {
  readonly name = 'ANULADO' as const
  protected readonly nextStates: ProductionStateName[] = []
}

const productionStates: Record<ProductionStateName, ProductionState> = {
  BORRADOR: new DraftState(),
  VALIDANDO_STOCK: new ValidatingStockState(),
  RECHAZADO: new RejectedState(),
  CONFIRMADO: new ConfirmedState(),
  EN_PRODUCCION: new InProductionState(),
  CON_MERMA: new WithWasteState(),
  FINALIZADO: new FinishedState(),
  AJUSTADO: new AdjustedState(),
  ANULADO: new CancelledState(),
}

export class ProductionBatch {
  private state: ProductionState

  constructor(
    public readonly id: number,
    public readonly code: string,
    public readonly productId: number,
    public readonly recipeId: number,
    public readonly targetUnits: number,
    public obtainedUnits: number,
    public readonly responsibleUserId: number,
    public readonly createdAt: Date,
    public finishedAt: Date | null,
    stateName: ProductionStateName = 'BORRADOR',
    public movementIds: number[] = [],
    public observations = '',
  ) {
    this.state = productionStates[stateName]
  }

  get stateName() {
    return this.state.name
  }

  transitionTo(next: ProductionStateName) {
    if (!this.state.canMoveTo(next)) {
      throw new DomainError('TRANSICION_INVALIDA', `No se puede pasar de ${this.state.name} a ${next}.`)
    }
    this.state = productionStates[next]
  }

  finish(obtainedUnits: number, movementIds: number[], at: Date) {
    if (obtainedUnits < 0) throw new DomainError('UNIDADES_INVALIDAS', 'La cantidad obtenida no debe ser negativa.')
    this.obtainedUnits = obtainedUnits
    this.movementIds = [...movementIds]
    this.finishedAt = at
    if (this.stateName !== 'FINALIZADO') this.transitionTo('FINALIZADO')
  }

  clone() {
    return new ProductionBatch(
      this.id,
      this.code,
      this.productId,
      this.recipeId,
      this.targetUnits,
      this.obtainedUnits,
      this.responsibleUserId,
      new Date(this.createdAt),
      this.finishedAt ? new Date(this.finishedAt) : null,
      this.stateName,
      [...this.movementIds],
      this.observations,
    )
  }
}
