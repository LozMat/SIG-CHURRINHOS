import Decimal from 'decimal.js'

export type YieldInput = { estimated: number; actual: number; waste: number; fractional: boolean }
export function yieldEstimate(
  target: number,
  productLoss: number,
  ingredients: YieldInput[],
  fractional: boolean,
) {
  const lost = ingredients.find((i) => i.waste > 0)
  const base = lost?.estimated ?? target
  const loss = lost?.waste ?? productLoss
  let estimate = new Decimal(target).minus(productLoss)
  const comparable = !lost || (lost.fractional && base > 0)
  if (lost && comparable) {
    const usable = Decimal.max(0, new Decimal(lost.actual).minus(lost.waste))
    estimate = Decimal.min(target, usable.times(target).div(base))
  }
  return {
    estimate: Decimal.max(0, estimate)
      .toDecimalPlaces(fractional ? 3 : 0, fractional ? Decimal.ROUND_HALF_UP : Decimal.ROUND_FLOOR)
      .toNumber(),
    comparable,
    base,
    loss,
  }
}
export function exceeds(value: number, base: number, threshold: number | null) {
  return (
    threshold !== null && base > 0 && new Decimal(value).abs().times(100).gt(new Decimal(base).times(threshold))
  )
}
