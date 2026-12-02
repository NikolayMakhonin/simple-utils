export function min(a: number, b: number | null | undefined): number
export function min(a: number | null | undefined, b: number): number
export function min(
  a: number | null | undefined,
  b: number | null | undefined,
): number | null | undefined
export function min(
  a: number | null | undefined,
  b: number | null | undefined,
): number | null | undefined {
  if (Number.isNaN(a) || Number.isNaN(b)) {
    throw new Error(`[min] a (${a}) and b (${b}) should not be NaN`)
  }
  if (a == null) {
    return b
  }
  if (b == null) {
    return a
  }
  return Math.min(a, b)
}

export function max(a: number, b: number | null | undefined): number
export function max(a: number | null | undefined, b: number): number
export function max(
  a: number | null | undefined,
  b: number | null | undefined,
): number | null | undefined
export function max(
  a: number | null | undefined,
  b: number | null | undefined,
): number | null | undefined {
  if (Number.isNaN(a) || Number.isNaN(b)) {
    throw new Error(`[max] a (${a}) and b (${b}) should not be NaN`)
  }
  if (a == null) {
    return b
  }
  if (b == null) {
    return a
  }
  return Math.max(a, b)
}

export function minMax(
  value: number,
  min: number | null | undefined,
  max: number | null | undefined,
): number
export function minMax(
  value: number | null | undefined,
  min: number,
  max: number | null | undefined,
): number
export function minMax(
  value: number | null | undefined,
  min: number | null | undefined,
  max: number,
): number
export function minMax(
  value: number | null | undefined,
  _min: number | null | undefined,
  _max: number | null | undefined,
): number | null | undefined
export function minMax(
  value: number | null | undefined,
  _min: number | null | undefined,
  _max: number | null | undefined,
): number | null | undefined {
  // min() and max() below throw for NaN too.
  // Their message names their own arguments a and b, not the arguments of this call
  if (Number.isNaN(value) || Number.isNaN(_min) || Number.isNaN(_max)) {
    throw new Error(
      `[minMax] value (${value}), min (${_min}), and max (${_max}) should not be NaN`,
    )
  }
  if (_min != null && _max != null && _min > _max) {
    throw new Error(`[minMax] min (${_min}) should be <= max (${_max})`)
  }
  return min(max(value, _min), _max)
}
