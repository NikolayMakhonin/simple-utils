/**
 * Escapes the characters that have a meaning in a pattern of a regular expression, so that the text matches itself
 * outside a character class, with the flag u and without it; gives null for null and undefined
 */
export function escapeRegExp(text: string): string
export function escapeRegExp(text: string | null | undefined): string | null
export function escapeRegExp(text: string | null | undefined): string | null {
  if (text == null) {
    return null
  }
  return text.replace(SPECIAL_CHARACTERS, '\\$&')
}

const SPECIAL_CHARACTERS = /[/\\^$*+?.()|[\]{}]/gu
