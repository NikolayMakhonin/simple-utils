import { describe, it, expect, vi, afterEach } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import {
  urlGetBoolean,
  urlGetFloat,
  urlGetInt,
  urlGetParams,
  urlGetString,
  urlGetStrings,
} from './params'

describe('url params', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./params.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(1609)
  })
})

describe('urlGetParams', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns empty params without location', () => {
    expect(urlGetParams().toString()).toBe('')
  })

  it('reads location in a web worker, which has no window', () => {
    vi.stubGlobal('location', new URL('https://example.test/worker.js?a=1'))
    expect(urlGetParams().get('a')).toBe('1')
  })

  it('without urlOrParams, the other getters read location too, also with other options', () => {
    vi.stubGlobal(
      'location',
      new URL('https://example.test/?some-name=1&text=x'),
    )
    expect(urlGetString('some-name')).toBe('1')
    expect(urlGetStrings('some-name')).toEqual(['1'])
    expect(urlGetBoolean('text')).toBeNull()
    expect(urlGetInt('text')).toBeNull()
    expect(urlGetFloat('text')).toBeNull()
    const options = { looseNames: true }
    expect(urlGetBoolean('someName', options)).toBe(true)
    expect(urlGetInt('someName', options)).toBe(1)
    expect(urlGetFloat('someName', options)).toBe(1)
  })
})
