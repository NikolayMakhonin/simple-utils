/**
 * Escapes the characters that have a meaning in a pattern of a regular expression. The result matches exactly this text,
 * wherever it stands in the pattern and whatever flags the pattern has. In a character class, such as [abc], it stands
 * for each character of the text. Gives null for null and undefined
 */
export function escapeRegExp(text: string): string
export function escapeRegExp(text: string | null | undefined): string | null
export function escapeRegExp(text: string | null | undefined): string | null {
  if (text == null) {
    return null
  }
  return text.replace(SPECIAL_CHARACTERS, toEscape)
}

// A digit at the start of the text would become a part of a back reference right before it, such as \1. In a character
// class, a hyphen makes a range, such as [a-z], and with the flag v, two equal punctuation marks side by side, such as &&
// or ::, are an operator or an error
const SPECIAL_CHARACTERS = /(?:^\d)|[-&!#%,:;<=>@`~/\\^$*+?.()|[\]{}]/gu

// A backslash before one of these is right at every place and with every flag. Before another character, it can be an
// error with the flag u
const CHARACTERS_WITH_BACKSLASH = '/\\^$*+?.()|[]{}'

/** Gives a special character with a backslash, such as \., or by its code, such as \x2d for a hyphen */
function toEscape(char: string): string {
  return CHARACTERS_WITH_BACKSLASH.includes(char)
    ? `\\${char}`
    : `\\x${char.charCodeAt(0).toString(HEX_RADIX)}`
}

const HEX_RADIX = 16
