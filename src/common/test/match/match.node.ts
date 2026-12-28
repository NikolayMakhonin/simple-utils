import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('match', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./match.ts', import.meta.url),
        new URL('./matchPlainValue.ts', import.meta.url),
        new URL('./check.ts', import.meta.url),
        new URL('./report.ts', import.meta.url),
        new URL('./helpers.ts', import.meta.url),
        new URL('./Matcher.ts', import.meta.url),
        new URL('./matchers/arrays.ts', import.meta.url),
        new URL('./matchers/custom.ts', import.meta.url),
        new URL('./matchers/getExpectedLength.ts', import.meta.url),
        new URL('./matchers/logic.ts', import.meta.url),
        new URL('./matchers/matchArrayBuffer.ts', import.meta.url),
        new URL('./matchers/matchDeep.ts', import.meta.url),
        new URL('./matchers/matchPart.ts', import.meta.url),
        new URL('./matchers/matchValueState.ts', import.meta.url),
        new URL('./matchers/matchWithType.ts', import.meta.url),
        new URL('./matchers/numbers.ts', import.meta.url),
        new URL('./matchers/objects.ts', import.meta.url),
        new URL('./matchers/ranges.ts', import.meta.url),
        new URL('./matchers/strings.ts', import.meta.url),
        new URL('./matchers/values.ts', import.meta.url),
        new URL('./matchers/constants.ts', import.meta.url),
        new URL('./matchers/addNestedResult.ts', import.meta.url),
        new URL('./matchers/getTypeMismatch.ts', import.meta.url),
        new URL('./matchers/MatcherAny.ts', import.meta.url),
        new URL('./matchers/MatcherArray.ts', import.meta.url),
        new URL('./matchers/MatcherArrayItem.ts', import.meta.url),
        new URL('./matchers/MatcherConvert.ts', import.meta.url),
        new URL('./matchers/MatcherCustom.ts', import.meta.url),
        new URL('./matchers/MatcherFew.ts', import.meta.url),
        new URL('./matchers/MatcherIn.ts', import.meta.url),
        new URL('./matchers/MatcherInstanceOf.ts', import.meta.url),
        new URL('./matchers/MatcherIs.ts', import.meta.url),
        new URL('./matchers/MatcherNever.ts', import.meta.url),
        new URL('./matchers/MatcherNot.ts', import.meta.url),
        new URL('./matchers/MatcherNumber.ts', import.meta.url),
        new URL('./matchers/MatcherObject.ts', import.meta.url),
        new URL('./matchers/MatcherObjectEntry.ts', import.meta.url),
        new URL('./matchers/MatcherRef.ts', import.meta.url),
        new URL('./matchers/MatcherString.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(17409)
  })
})
