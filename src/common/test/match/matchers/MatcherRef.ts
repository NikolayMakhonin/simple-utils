import { match } from '../match'
import { Matcher } from '../Matcher'
import type { Expected, MatcherResult } from '../types'

/**
 * Gets its expected value only after its creation, so the expected value can hold this matcher itself. This serves to
 * check a structure of any depth, such as a tree. The matchers that the methods set and name give always have the same
 * expected value as this one
 */
export class MatcherRef<T> extends Matcher<T> {
  // The matchers that set and name give share this object, so they also get a value that is set later. The object inside
  // it tells an expected value of undefined from a missing one
  private readonly _shared: { expected?: { value: Expected<T> } } = {}

  /** What the value has to match. As long as it is not set, reading it and match throw */
  get expected(): Expected<T> {
    const { expected } = this._shared
    if (expected == null) {
      throw new Error('[test][MatcherRef] expected is not set')
    }
    return expected.value
  }

  set expected(value: Expected<T>) {
    this._shared.expected = { value }
  }

  override match(actual: T): MatcherResult {
    const result = match(actual, this.expected)
    return { result: result.result, nested: [{ result }] }
  }

  protected override nameDefault(): string {
    return 'ref'
  }
}
