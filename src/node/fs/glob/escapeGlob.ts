/**
 * Escapes a path for a glob of createMatchPath, so that the glob matches exactly this path. Each character that has a
 * meaning in a glob becomes a class of one character, so `a(1)` gives `a[(]1[)]`.
 * If the path stands at the start of the glob and can begin with ! or ^, put `./` in front of it, because
 * createMatchPath reads these two characters there as its marks
 */
export function escapeGlob(text: string): string {
  return text.replace(GLOB_SYNTAX, '[$&]')
}

// The characters that have a meaning in a glob of picomatch, without !, +, and @. These three have a meaning only
// before a (, and every ( becomes a class. The space is here because createMatchPath drops the spaces around a glob.
// A backslash would escape a character for picomatch too, but createMatchPath turns every backslash into a slash
const GLOB_SYNTAX = /[*?[\](){}|" ]/gu
