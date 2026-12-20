import Decimal from 'decimal.js'
import { DomainError } from './errors'

const round = (value: Decimal) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
export const money = (value: Decimal.Value = 0) => round(new Decimal(value))

export class EconomicLine {
  readonly subtotal: Decimal

  static fromTotal(concept: string, quantity: number, total: number, extras = 0) {
    if (extras > total)
      throw new DomainError('ADICIONAL_INVALIDO', 'El importe total debe incluir los gastos asociados.')
    const price = money(total).minus(extras).div(quantity)
    return new EconomicLine(concept, quantity, round(price).toNumber(), extras, total)
  }

  constructor(
    readonly concept: string,
    readonly quantity: number,
    readonly unitPrice: number,
    readonly extras: number,
    agreedTotal?: number,
  ) {
    this.subtotal =
      agreedTotal !== undefined ? money(agreedTotal) : round(new Decimal(quantity).times(unitPrice)).plus(extras)
  }
}

export abstract class Discount {
  constructor(readonly value: number) {}
  abstract on(subtotal: Decimal): Decimal

  static create(type: 'FIJO' | 'PORCENTAJE', value: number) {
    return type === 'FIJO' ? new FixedDiscount(value) : new PercentageDiscount(value)
  }
}

class FixedDiscount extends Discount {
  on() { return money(this.value) }
}

class PercentageDiscount extends Discount {
  on(subtotal: Decimal) { return round(subtotal.times(this.value).div(100)) }
}

export class CommercialTotal {
  readonly subtotal: Decimal
  readonly discountAmount: Decimal
  readonly total: Decimal

  constructor(lines: EconomicLine[], shippingCharged = 0, discount?: Discount, discountLimit = 100) {
    this.subtotal = lines.reduce((sum, line) => sum.plus(line.subtotal), money())
    this.discountAmount = discount?.on(this.subtotal) ?? money()
    if (this.discountAmount.gt(this.subtotal) || (discount instanceof PercentageDiscount && discount.value > 100)) {
      throw new DomainError('DESCUENTO_INVALIDO', 'El descuento no puede superar el subtotal de la venta.')
    }
    const exceedsLimit = discount instanceof PercentageDiscount
      ? discount.value > discountLimit
      : this.discountAmount.gt(this.subtotal.times(discountLimit).div(100))
    if (exceedsLimit) {
      throw new DomainError('DESCUENTO_NO_AUTORIZADO', `Tu permiso admite un descuento de hasta ${discountLimit}% sobre los productos.`)
    }
    this.total = this.subtotal.minus(this.discountAmount).plus(shippingCharged)
  }
}

/** Las compensaciones conservan su tipo y restan su importe de la columna original. */
export class EconomicBalance {
  income = money()
  expenses = money()

  add(type: 'INGRESO' | 'EGRESO', value: Decimal.Value) {
    if (type === 'INGRESO') this.income = this.income.plus(value)
    else this.expenses = this.expenses.plus(value)
    return this
  }

  get result() { return this.income.minus(this.expenses) }

  toJSON() {
    return { income: this.income.toNumber(), expenses: this.expenses.toNumber(), result: this.result.toNumber() }
  }
}
