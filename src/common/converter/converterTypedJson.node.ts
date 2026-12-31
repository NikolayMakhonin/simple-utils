import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { converterTypedJson } from './converterTypedJson'

describe('converterTypedJson', () => {
  it('Buffer', () => {
    const value = Buffer.from([1, 255])
    const data: unknown = converterTypedJson.to([value])
    expect(data).toStrictEqual([{ $Buffer: [1, 255] }])
    expect(converterTypedJson.from(data)).toStrictEqual([value])
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./converterTypedJson.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(2427)
  })
})
