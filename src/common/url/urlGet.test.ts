import { describe, it, expect } from 'vitest'
import {
  urlGetBoolean,
  urlGetFloat,
  urlGetInt,
  urlGetParams,
  urlGetString,
  urlGetStrings,
  urlParamToBoolean,
  urlParamToFloat,
  urlParamToInt,
} from './urlGet'

describe('urlGet', () => {
  it('urlGetParams', () => {
    const params = new URLSearchParams('a=1')
    expect(urlGetParams(params)).toBe(params)
    const url = new URL('https://example.test/?a=1')
    expect(urlGetParams(url)).toBe(url.searchParams)
    expect(urlGetParams('https://example.test/?a=1').get('a')).toBe('1')
  })

  it('urlParamTo', () => {
    expect(urlParamToBoolean(null)).toBe(null)
    expect(urlParamToBoolean(' TRUE ')).toBe(true)
    expect(urlParamToBoolean('1')).toBe(true)
    expect(urlParamToBoolean('no')).toBe(false)
    expect(urlParamToBoolean('x')).toBe(null)

    expect(urlParamToInt(null)).toBe(null)
    expect(urlParamToInt(' 12 ')).toBe(12)
    expect(urlParamToInt('x')).toBe(null)
    expect(urlParamToInt('1e3')).toBe(1000)
    // A text other than an integer gives null, never the integer at its start
    expect(urlParamToInt('')).toBe(null)
    expect(urlParamToInt('1.5')).toBe(null)
    expect(urlParamToInt('12abc')).toBe(null)
    // Number rounds an integer outside the safe integers
    expect(urlParamToInt('9007199254740993')).toBe(null)

    expect(urlParamToFloat(null)).toBe(null)
    expect(urlParamToFloat(' 1.5 ')).toBe(1.5)
    expect(urlParamToFloat('x')).toBe(null)
    // A text other than a number gives null, never the number at its start
    expect(urlParamToFloat('')).toBe(null)
    expect(urlParamToFloat('1,5')).toBe(null)
  })

  it('urlGet', () => {
    const url = 'https://example.test/?some-name=x&flag=yes&count=5&rate=0.5'
    expect(urlGetString('absent', url)).toBe(null)
    expect(urlGetString('SomeName', url)).toBe(null)
    // With looseNames, names are compared ignoring case and every character
    // other than letters, digits, and _, so SomeName finds some-name
    expect(urlGetString('SomeName', url, { looseNames: true })).toBe('x')
    // Letters outside ASCII count, so a Cyrillic name finds its own param
    expect(
      urlGetString('язык', 'https://example.test/?режим=a&язык=ru', {
        looseNames: true,
      }),
    ).toBe('ru')
    expect(urlGetBoolean('flag', url)).toBe(true)
    expect(urlGetInt('count', url)).toBe(5)
    expect(urlGetFloat('rate', url)).toBe(0.5)
    expect(urlGetBoolean('some-name', url)).toBe(null)
    expect(urlGetString('flag', url, { strict: true })).toBe('yes')
    expect(urlGetBoolean('absent', url, { strict: true })).toBe(null)
  })

  it('repeated names', () => {
    const url = 'https://example.test/?a=1&b=2&a=3&A=4'
    expect(urlGetStrings('absent', url)).toBe(null)
    expect(urlGetStrings('b', url)).toEqual(['2'])
    expect(urlGetStrings('a', url)).toEqual(['1', '3'])
    expect(urlGetStrings('a', url, { looseNames: true })).toEqual([
      '1',
      '3',
      '4',
    ])
    // A person who adds a param again expects the value typed last to apply
    expect(urlGetString('a', url)).toBe('3')
    expect(urlGetString('a', url, { looseNames: true })).toBe('4')
  })

  it('errors', () => {
    const url = 'https://example.test/?a=1&a=2&flag=x&count=1.5&rate=x&B=1&b=2'
    expect(() => urlGetString('a', url, { strict: true })).toThrow(
      '[urlGetString] the URL sets the param (a) 2 times',
    )
    expect(() =>
      urlGetString('b', url, { looseNames: true, strict: true }),
    ).toThrow('[urlGetString] the URL sets the param (b) 2 times')
    expect(() => urlGetBoolean('flag', url, { strict: true })).toThrow(
      '[urlGetBoolean] the param (flag) has the value (x), which is no boolean',
    )
    expect(() => urlGetInt('count', url, { strict: true })).toThrow(
      '[urlGetInt] the param (count) has the value (1.5), which is no safe integer',
    )
    expect(() => urlGetFloat('rate', url, { strict: true })).toThrow(
      '[urlGetFloat] the param (rate) has the value (x), which is no number',
    )
  })
})
