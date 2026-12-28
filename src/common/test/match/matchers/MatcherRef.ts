import { match } from '../match'
import { Matcher } from '../Matcher'
import type { Expected, MatcherResult } from '../types'

/**
 * Gets its expected value only after its creation, so the expected value can hold this matcher itself. This serves to
 * check a structure of any depth, such as a tree
 */
export class MatcherRef<T> extends Matcher<T> {
  // The object tells an expected value of undefined from a missing one
  #expected: null | { value: Expected<T> } = null

  /** What the value has to match. As long as it is not set, reading it and match throw */
  get expected(): Expected<T> {
    if (this.#expected == null) {
      throw new Error('[test][MatcherRef] expected is not set')
    }
    return this.#expected.value
  }

  set expected(value: Expected<T>) {
    this.#expected = { value }
  }

  override match(actual: T): MatcherResult {
    const result = match(actual, this.expected)
    return { result: result.result, nested: [{ result }] }
  }

  protected override nameDefault(): string {
    return 'ref'
  }
}
