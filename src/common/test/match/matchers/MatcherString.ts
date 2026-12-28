import type { MatcherResult } from '../types'
import { Matcher, type MatcherArgs } from '../Matcher'

export type MatchStringPattern = RegExp | ((actual: string) => MatcherResult)

export type MatchStringArgs = MatcherArgs<string> & {
  pattern?: null | MatchStringPattern
}

export class MatcherString extends Matcher<
  string,
  MatchStringArgs | undefined | null
> {
  match(actual: string): MatcherResult {
    if (actual == null) {
      return `Expected string, got ${actual}`
    }
    if (typeof actual !== 'string') {
      return `Expected string, got "${typeof actual}"`
    }
    if (this._args == null) {
      return true
    }
    const { pattern } = this._args
    if (pattern != null) {
      if (typeof pattern === 'function') {
        return pattern(actual)
      }
      if (actual.search(pattern) === -1) {
        return false
      }
    }
    return true
  }

  nameDefault(): string {
    return this._args?.pattern ? `string(${this._args.pattern})` : 'string'
  }
}
