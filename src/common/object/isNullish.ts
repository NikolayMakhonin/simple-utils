// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- A caller can check the type of the value by a type argument, isNullish<string>(value)
export function isNullish<T>(
  value: T | null | undefined,
): value is null | undefined {
  return value == null
}

export function isNotNullish<T>(
  value: T | null | undefined,
): value is NonNullable<T> {
  return value != null
}
