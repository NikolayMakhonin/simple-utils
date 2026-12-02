import { describe, it, expect } from 'vitest'
import { Random } from './Random'

describe('Random', () => {
  it('stats', () => {
    // A uniform distribution on [0, 1) has the mean 1/2, the variance 1/12,
    // and the fourth central moment 1/80.
    // Over count values, their mean deviates from 1/2 by sqrt(1/12 / count) in one standard deviation,
    // and their variance from 1/12 by sqrt((1/80 - 1/144) / count),
    // so the checks below allow 5 standard deviations.
    // With a fixed seed and count, the values are the same in every run
    const count = 1_000_000
    const rnd = new Random(0)
    let sum = 0
    let sumSqr = 0
    for (let i = 0; i < count; i++) {
      const value = rnd.next()
      sum += value
      sumSqr += value * value
    }
    const avg = sum / count
    const dispersion = sumSqr / count - avg ** 2
    expect(Math.abs(avg - 1 / 2)).toBeLessThan(5 * Math.sqrt(1 / 12 / count))
    expect(Math.abs(dispersion - 1 / 12)).toBeLessThan(
      5 * Math.sqrt((1 / 80 - 1 / 144) / count),
    )
  })

  it('long sequence', () => {
    const count = 6_000_000
    const rnd = new Random(0)
    for (let i = 0; i < count; i++) {
      rnd.next()
    }
    // After count calls the state is the seed increased count times by 0x6d2b79f5 modulo 2^32
    const rndExpected = new Random(Math.imul(count, 0x6d2b79f5))
    for (let i = 0; i < 10; i++) {
      expect(rnd.next()).toBe(rndExpected.next())
    }
  })

  it('errors', () => {
    expect(() => new Random(NaN)).toThrow(
      '[random][getRandomFunc] seed (NaN) must be an integer',
    )
    expect(() => new Random(1.5)).toThrow('seed (1.5)')
    expect(() => new Random(Infinity)).toThrow('seed (Infinity)')
  })
})
