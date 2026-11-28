import { describe, it, expect } from 'vitest'
import {
  ceilFraction,
  ceilPrecision,
  fixFloat,
  floorFraction,
  floorPrecision,
  roundFraction,
  roundPrecision,
} from './round'

describe('round', () => {
  function testRound(
    func: (value: number) => number,
    input: number,
    expected: number,
  ) {
    const MIN_EPSILON = 1.1103e-16
    const MAX_EPSILON = 2.8486e-16

    if (input !== 0) {
      expect(input - input * MIN_EPSILON).not.toBe(input)
    }

    expect(func(input)).toBe(expected)
    expect(func(input + input * MAX_EPSILON)).toBe(expected)
    expect(func(input - input * MAX_EPSILON)).toBe(
      Object.is(input, -0) ? 0 : expected,
    )
  }

  const testRoundPrecision = (
    input: number,
    precision: number,
    expected: number,
  ) => {
    testRound(o => roundPrecision(o, precision), input, expected)
  }

  const testFloorPrecision = (
    input: number,
    precision: number,
    expected: number,
  ) => {
    testRound(o => floorPrecision(o, precision), input, expected)
  }

  const testCeilPrecision = (
    input: number,
    precision: number,
    expected: number,
  ) => {
    testRound(o => ceilPrecision(o, precision), input, expected)
  }

  const testRoundFraction = (
    input: number,
    fraction: number,
    expected: number,
  ) => {
    testRound(o => roundFraction(o, fraction), input, expected)
  }

  const testFloorFraction = (
    input: number,
    fraction: number,
    expected: number,
  ) => {
    testRound(o => floorFraction(o, fraction), input, expected)
  }

  const testCeilFraction = (
    input: number,
    fraction: number,
    expected: number,
  ) => {
    testRound(o => ceilFraction(o, fraction), input, expected)
  }

  it('roundPrecision', () => {
    expect(Math.round(9.5)).toBe(10)
    expect(Math.round(-9.5)).toBe(-9)
    expect(Math.round(9.499999999)).toBe(9)
    expect(Math.round(-9.499999999)).toBe(-9)
    expect(Math.round(9.500000001)).toBe(10)
    expect(Math.round(-9.500000001)).toBe(-10)

    testRoundPrecision(0, 1, 0)
    testRoundPrecision(-0, 1, -0)
    testRoundPrecision(9, 1, 9)
    testRoundPrecision(-9, 1, -9)
    testRoundPrecision(9.5, 1, 10)
    testRoundPrecision(-9.5, 1, -9)
    testRoundPrecision(9.499999999, 1, 9)
    testRoundPrecision(-9.499999999, 1, -9)
    testRoundPrecision(9.999999999, 1, 10)
    testRoundPrecision(-9.999999999, 1, -10)
    testRoundPrecision(9.500000001, 1, 10)
    testRoundPrecision(-9.500000001, 1, -10)

    testRoundPrecision(9.0e-50, 1, 9.0e-50)
    testRoundPrecision(-9.0e-50, 1, -9.0e-50)
    testRoundPrecision(9.5e-50, 1, 1.0e-49)
    testRoundPrecision(-9.5e-50, 1, -9.0e-50)
    testRoundPrecision(9.499999999e-50, 1, 9.0e-50)
    testRoundPrecision(-9.499999999e-50, 1, -9.0e-50)
    testRoundPrecision(9.999999999e-50, 1, 1.0e-49)
    testRoundPrecision(-9.999999999e-50, 1, -1.0e-49)
    testRoundPrecision(9.500000001e-50, 1, 1.0e-49)
    testRoundPrecision(-9.500000001e-50, 1, -1.0e-49)
  })

  it('floorPrecision', () => {
    expect(Math.floor(9.0)).toBe(9)
    expect(Math.floor(-9.0)).toBe(-9)
    expect(Math.floor(9.0000001)).toBe(9)
    expect(Math.floor(-9.0000001)).toBe(-10)
    expect(Math.floor(9.9999999)).toBe(9)
    expect(Math.floor(-9.9999999)).toBe(-10)

    testFloorPrecision(0, 1, 0)
    testFloorPrecision(-0, 1, -0)
    testFloorPrecision(9, 1, 9)
    testFloorPrecision(-9, 1, -9)
    testFloorPrecision(9.0, 1, 9)
    testFloorPrecision(-9.0, 1, -9)
    testFloorPrecision(9.0000001, 1, 9)
    testFloorPrecision(-9.0000001, 1, -10)
    testFloorPrecision(9.9999999, 1, 9)
    testFloorPrecision(-9.9999999, 1, -10)

    testFloorPrecision(9.0e-50, 1, 9.0e-50)
    testFloorPrecision(-9.0e-50, 1, -9.0e-50)
    testFloorPrecision(9.0e-50, 1, 9.0e-50)
    testFloorPrecision(-9.0e-50, 1, -9.0e-50)
    testFloorPrecision(9.0000001e-50, 1, 9.0e-50)
    testFloorPrecision(-9.0000001e-50, 1, -1.0e-49)
    testFloorPrecision(9.9999999e-50, 1, 9.0e-50)
    testFloorPrecision(-9.9999999e-50, 1, -1.0e-49)
  })

  it('ceilPrecision', () => {
    expect(Math.ceil(9.0)).toBe(9)
    expect(Math.ceil(-9.0)).toBe(-9)
    expect(Math.ceil(9.0000001)).toBe(10)
    expect(Math.ceil(-9.0000001)).toBe(-9)
    expect(Math.ceil(9.9999999)).toBe(10)
    expect(Math.ceil(-9.9999999)).toBe(-9)

    testCeilPrecision(0, 1, 0)
    testCeilPrecision(-0, 1, -0)
    testCeilPrecision(9, 1, 9)
    testCeilPrecision(-9, 1, -9)
    testCeilPrecision(9.0, 1, 9)
    testCeilPrecision(-9.0, 1, -9)
    testCeilPrecision(9.0000001, 1, 10)
    testCeilPrecision(-9.0000001, 1, -9)
    testCeilPrecision(9.9999999, 1, 10)
    testCeilPrecision(-9.9999999, 1, -9)

    testCeilPrecision(9.0e-50, 1, 9.0e-50)
    testCeilPrecision(-9.0e-50, 1, -9.0e-50)
    testCeilPrecision(9.0e-50, 1, 9.0e-50)
    testCeilPrecision(-9.0e-50, 1, -9.0e-50)
    testCeilPrecision(9.0000001e-50, 1, 1.0e-49)
    testCeilPrecision(-9.0000001e-50, 1, -9.0e-50)
    testCeilPrecision(9.9999999e-50, 1, 1.0e-49)
    testCeilPrecision(-9.9999999e-50, 1, -9.0e-50)
  })

  it('roundFraction', () => {
    expect(Math.round(-0)).toBe(-0)
    expect(Math.round(-0.1)).toBe(-0)
    expect(Math.round(9.5)).toBe(10)
    expect(Math.round(-9.5)).toBe(-9)
    expect(Math.round(9.499999999)).toBe(9)
    expect(Math.round(-9.499999999)).toBe(-9)
    expect(Math.round(9.500000001)).toBe(10)
    expect(Math.round(-9.500000001)).toBe(-10)

    testRoundFraction(0, 0, 0)
    testRoundFraction(-0, 0, -0)
    testRoundFraction(0.1, 0, 0)
    testRoundFraction(-0.1, 0, -0)
    testRoundFraction(9, 0, 9)
    testRoundFraction(-9, 0, -9)
    testRoundFraction(9.5, 0, 10)
    testRoundFraction(-9.5, 0, -9)
    testRoundFraction(9.499999999, 0, 9)
    testRoundFraction(-9.499999999, 0, -9)
    testRoundFraction(9.500000001, 0, 10)
    testRoundFraction(-9.500000001, 0, -10)

    testRoundFraction(0, 0, 0)
    testRoundFraction(-0, 0, -0)
    testRoundFraction(0.5, 0, 1)
    testRoundFraction(-0.5, 0, -0)
    testRoundFraction(0.499999999, 0, 0)
    testRoundFraction(-0.499999999, 0, -0)
    testRoundFraction(0.500000001, 0, 1)
    testRoundFraction(-0.500000001, 0, -1)

    testRoundFraction(0.09, 0, 0)
    testRoundFraction(-0.09, 0, -0)
    testRoundFraction(9.0e-10, 0, 0)
    testRoundFraction(-9.0e-10, 0, -0)
  })

  it('floorFraction', () => {
    expect(Math.floor(-0)).toBe(-0)
    expect(Math.floor(-0.1)).toBe(-1)
    expect(Math.floor(9.5)).toBe(9)
    expect(Math.floor(-9.5)).toBe(-10)
    expect(Math.floor(9.499999999)).toBe(9)
    expect(Math.floor(-9.499999999)).toBe(-10)
    expect(Math.floor(9.500000001)).toBe(9)
    expect(Math.floor(-9.500000001)).toBe(-10)

    testFloorFraction(0, 0, 0)
    testFloorFraction(-0, 0, -0)
    testFloorFraction(0.1, 0, 0)
    testFloorFraction(-0.1, 0, -1)
    testFloorFraction(9, 0, 9)
    testFloorFraction(-9, 0, -9)
    testFloorFraction(9.5, 0, 9)
    testFloorFraction(-9.5, 0, -10)
    testFloorFraction(9.499999999, 0, 9)
    testFloorFraction(-9.499999999, 0, -10)
    testFloorFraction(9.500000001, 0, 9)
    testFloorFraction(-9.500000001, 0, -10)

    testFloorFraction(0.9, 0, 0)
    testFloorFraction(-0.9, 0, -1)
    testFloorFraction(9.0e-10, 0, 0)
    testFloorFraction(-9.0e-10, 0, -1)
  })

  it('ceilFraction', () => {
    expect(Math.ceil(-0)).toBe(-0)
    expect(Math.ceil(-0.1)).toBe(-0)
    expect(Math.ceil(9.5)).toBe(10)
    expect(Math.ceil(-9.5)).toBe(-9)
    expect(Math.ceil(9.499999999)).toBe(10)
    expect(Math.ceil(-9.499999999)).toBe(-9)
    expect(Math.ceil(9.500000001)).toBe(10)
    expect(Math.ceil(-9.500000001)).toBe(-9)

    testCeilFraction(0, 0, 0)
    testCeilFraction(-0, 0, -0)
    testCeilFraction(0.1, 0, 1)
    testCeilFraction(-0.1, 0, -0)
    testCeilFraction(9, 0, 9)
    testCeilFraction(-9, 0, -9)
    testCeilFraction(9.5, 0, 10)
    testCeilFraction(-9.5, 0, -9)
    testCeilFraction(9.499999999, 0, 10)
    testCeilFraction(-9.499999999, 0, -9)
    testCeilFraction(9.500000001, 0, 10)
    testCeilFraction(-9.500000001, 0, -9)

    testCeilFraction(0.09, 0, 1)
    testCeilFraction(-0.09, 0, -0)
    testCeilFraction(9.0e-10, 0, 1)
    testCeilFraction(-9.0e-10, 0, -0)
  })

  it('extra', () => {
    expect(fixFloat(49.34000000000001)).toBe(49.34)
    expect(fixFloat(9.9999999999901e-101)).toBe(9.99999999999e-101)

    testFloorFraction(0.00000011111, 2, 0)
    testFloorFraction(0.011111, 2, 0.01)
    testCeilFraction(0.0000001, 2, 0.01)
    testCeilFraction(0.0100001, 2, 0.02)
    testRoundFraction(0.0000001, 2, 0)
    testRoundFraction(0.0049999, 2, 0)
    testRoundFraction(0.005, 2, 0.01)
    testRoundFraction(0.0149999, 2, 0.01)
    testRoundFraction(0.015, 2, 0.02)

    testFloorFraction(111 * 1.18, 2, 130.98)

    testRoundPrecision(111, 1, 100)
    testRoundPrecision(111, 2, 110)
    testRoundPrecision(0.1, 1, 0.1)
    testRoundPrecision(0.01, 1, 0.01)
    testRoundPrecision(0.999, 2, 1)
    testRoundPrecision(9.05e-97, 2, 9.1e-97)
    testRoundPrecision(0.099999999999964, 13, 0.09999999999996)
    testRoundPrecision(0.099999999999964, 12, 0.1)
    testRoundPrecision(0.01 * 1.01 - 0.01, 13, 0.0001)
    testRoundPrecision(10.00000000000001, 1, 10)
    testRoundPrecision(1.05e-200, 5, 1.05e-200)
    testRoundPrecision(1.05e-50, 5, 1.05e-50)
  })
})
