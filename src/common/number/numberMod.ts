/**
 * Like `value % mod`, but the result is always in [0, mod), also for a negative value.
 * Throws for a value that is not finite and for a mod that is not a finite number > 0.
 */
export function numberMod(value: number, mod: number) {
  if (!Number.isFinite(value) || !Number.isFinite(mod) || mod <= 0) {
    throw new Error(
      `[numberMod] value (${value}) should be finite, and mod (${mod}) a finite number > 0`,
    )
  }
  const remainder = value % mod
  if (remainder < 0) {
    // The sum rounds up to mod for a remainder close to 0, while a result stays below mod
    const sum = remainder + mod
    return sum < mod ? sum : 0
  }
  // Adding 0 turns the remainder -0 of a negative multiple of mod into 0
  return remainder + 0
}
