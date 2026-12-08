export function isNullish(value: unknown): value is null | undefined {
  return value == null
}

export function isNotNullish<T>(value: T): value is NonNullable<T> {
  return value != null
}
