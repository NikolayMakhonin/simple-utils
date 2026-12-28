/**
 * Gives the reason why a value is not of the expected type, such as `Expected number, got null`, or null if it is of
 * this type. The types are those of typeof, but null and an array are no objects here
 */
export function getTypeMismatch(
  actual: unknown,
  type: 'array' | 'boolean' | 'number' | 'object' | 'string',
): string | null {
  const actualType = getTypeName(actual)
  return actualType === type ? null : `Expected ${type}, got ${actualType}`
}

function getTypeName(value: unknown): string {
  if (value === null) {
    return 'null'
  }
  return Array.isArray(value) ? 'array' : typeof value
}
