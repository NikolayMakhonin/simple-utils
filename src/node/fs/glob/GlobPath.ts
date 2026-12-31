import picomatch from 'picomatch'
import * as path from 'path'
import { escapeRegExp } from 'src/common/string/escape/escapeRegExp'
import { escapeGlob } from './escapeGlob'

/**
 * A glob as an absolute path, or as a relative one if there is no rootDir, in the form that toCanonicalPath gives
 */
export type GlobPath = {
  /** The glob for picomatch */
  pattern: string
  /** The path that has the same text as the glob */
  text: string
}

export function resolveGlob(glob: string, rootDir?: null | string): GlobPath {
  // A slash at the start leads to rootDir, while path.resolve would take it for the root folder of the drive
  const text = glob.startsWith('/') ? `.${glob}` : glob
  const pattern = text.replace(PLAIN_PARENTHESES, '[(]$<text>[)]')
  if (rootDir == null) {
    return { pattern: toCanonicalPath(pattern), text: toCanonicalPath(text) }
  }
  const dir = path.resolve(rootDir)
  return {
    pattern: toCanonicalPath(path.resolve(escapeGlob(dir), pattern)),
    text: toCanonicalPath(path.resolve(dir, text)),
  }
}

// A pair of parentheses that belongs to a name, such as (app). Picomatch would read it as a group, which matches app.
// These parentheses are something else: a list of variants with |, the part of an extglob after one of ? * + @ !, and a
// class that begins with a parenthesis, such as [(]
const PLAIN_PARENTHESES = /(?<![?*+@![])\((?<text>[^()|]*)\)/gu

/**
 * Gives a regular expression for the paths that the glob matches. It also matches the path with the text of the glob,
 * so that a path with special characters in its names, such as `[...id]/page.ts`, finds its file as a glob.
 * It matches paths in the form that toCanonicalPath gives
 */
export function createRegExp(
  { pattern, text }: GlobPath,
  noCase?: null | boolean,
): RegExp {
  // Picomatch throws for an empty glob, which toCanonicalPath gives for the glob `.`
  if (!pattern) {
    return /^$/u
  }
  const regExp = picomatch.makeRe(pattern, {
    ...PICOMATCH_OPTIONS,
    nocase: !!noCase,
  })
  return regExp.test(text)
    ? regExp
    : new RegExp(`${regExp.source}|^${escapeRegExp(text)}$`, regExp.flags)
}

const PICOMATCH_OPTIONS = {
  // Reads every glob in the same way. Without this option, picomatch has a shorter way for some globs, by which c++
  // also matches the name c+
  fastpaths: false,
  // A wildcard also matches a name that starts with a dot
  dot: true,
  // The class [!a] matches every character except a, as in shells. Without this option, it matches a and !
  posix: true,
  // The mark ! is removed before, so a ! at the start belongs to a name
  nonegate: true,
  // A + matches itself, except in an extglob such as +(a). Without this option, picomatch leaves the + after a bracket
  // or a brace as a quantifier, so {+a,+b} gives an invalid regular expression
  regex: false,
  // Throws for a bracket without a pair. Without this option, x(y/*.ts gives a wrong regular expression
  strictBrackets: true,
  // Throws if the regular expression is invalid, as for [z-a]. Without this option, the glob matches nothing
  debug: true,
}

/**
 * Gives globs for the folders inside which the glob can match something. For `a/b/*.ts`, they are `a` and `a/b`. For
 * `a/**`, they are `a` and `a/**`, because this glob matches at every depth. The last of them can be the glob itself
 */
export function getParents({ pattern, text }: GlobPath): GlobPath[] {
  const patternNames = pattern.split('/')
  const textNames = text.split('/')
  const parents: GlobPath[] = []
  for (let i = 0; i < patternNames.length; i++) {
    const name = patternNames[i]
    // The glob can match at every depth from here, if the name has two stars, or if one of its brackets closes only
    // after a slash, as in a{.ts,/index.ts}
    const isAnyDepth =
      name.includes('**') ||
      name.split(/[([{]/u).length > name.split(/[)\]}]/u).length
    const parentNames = [...patternNames.slice(0, i), isAnyDepth ? '**' : name]
    parents.push({
      pattern: parentNames.join('/'),
      text: textNames.slice(0, i + 1).join('/'),
    })
    if (isAnyDepth) {
      break
    }
  }
  return parents
}

/**
 * Gives a path in the form in which the regular expressions of createRegExp match it. This form has forward slashes,
 * and is the same for each way to write the path. So `./a`, `b/../a`, and `a\` give `a`. The root folder /, and the
 * folder from which relative paths count, give the empty path.
 * An absolute path loses the slash at its start, which it has everywhere except in Windows. With this slash, picomatch
 * would not match directly in the root folder: two stars between two slashes match at least one folder there
 */
export function toCanonicalPath(filePath: string): string {
  const pathWithSlashes = filePath.includes('\\')
    ? filePath.replaceAll('\\', '/')
    : filePath
  // Most paths skip the normalization, because it can take longer than the rest of a call of matchPath
  const pathNormalized =
    pathWithSlashes.startsWith('.') || NOT_NORMALIZED.test(pathWithSlashes)
      ? path.posix.normalize(pathWithSlashes)
      : pathWithSlashes
  const start = pathNormalized.startsWith('/') ? 1 : 0
  const end = pathNormalized.endsWith('/')
    ? pathNormalized.length - 1
    : pathNormalized.length
  // In the path /, both slashes are the same one
  const canonicalPath = pathNormalized.substring(start, Math.max(start, end))
  return canonicalPath === '.' ? '' : canonicalPath
}

// A slash with another slash or one of the names . and .. behind it. The start of the path stays out of this pattern,
// because on absolute paths, the search for one that begins with a slash took 19 to 57% less time in Node.js
const NOT_NORMALIZED = /\/(?:\/|\.{1,2}(?:\/|$))/u
