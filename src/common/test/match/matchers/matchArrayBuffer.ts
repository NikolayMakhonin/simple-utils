import type { Matcher } from '../Matcher'
import { matchCustom } from './custom'

type Bytes = { readonly byteLength: number }

/**
 * Matches an ArrayBuffer or a view of one, such as a Uint8Array, by its bytes. If `expected` is a text, its bytes in
 * UTF-8 are compared. Without `expected`, it matches every ArrayBuffer and every view
 */
export function matchArrayBuffer<T extends Bytes>(
  expected?: null | string | Bytes,
): Matcher<T> {
  const expectedBytes = expected == null ? null : getBytes(expected)
  return matchCustom('array buffer', actual =>
    isBytes(actual)
      ? (getBytesMismatch(getBytes(actual), expectedBytes) ?? true)
      : 'Expected array buffer',
  )
}

function isBytes(value: unknown): value is Bytes {
  const bytes = value as null | undefined | Partial<Bytes>
  return typeof bytes?.byteLength === 'number'
}

function getBytes(value: string | Bytes): Uint8Array {
  if (typeof value === 'string') {
    return new TextEncoder().encode(value)
  }
  return ArrayBuffer.isView(value)
    ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    : new Uint8Array(value as ArrayBufferLike)
}

/** Gives the reason why the bytes are not as expected, or null if they are */
function getBytesMismatch(
  actual: Uint8Array,
  expected: null | Uint8Array,
): string | null {
  if (expected == null) {
    return null
  }
  if (actual.length !== expected.length) {
    return `Expected array buffer length to be ${expected.length}, got ${actual.length}`
  }
  for (let i = 0, len = expected.length; i < len; i++) {
    if (actual[i] !== expected[i]) {
      return `Expected array buffer byte ${i} to be ${expected[i]}, got ${actual[i]}`
    }
  }
  return null
}
