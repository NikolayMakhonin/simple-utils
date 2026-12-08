/** Whether two arrays have the same length and the same item at every index, by === */
export function equalArray(
  a: readonly unknown[],
  b: readonly unknown[],
): boolean {
  const { length } = a
  if (length !== b.length) {
    return false
  }

  for (let i = 0; i < length; i++) {
    if (a[i] !== b[i]) {
      return false
    }
  }

  return true
}
