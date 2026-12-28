import { describe, expect, it } from 'vitest'
import { EMPTY_FUNC } from 'src/common/constants'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { alertConsole } from './consoleIntercept'

describe('consoleIntercept', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./consoleIntercept.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(970)
  })
})

describe('alertConsole', () => {
  it('does nothing without a window', () => {
    expect(alertConsole()).toBe(EMPTY_FUNC)
  })
})
