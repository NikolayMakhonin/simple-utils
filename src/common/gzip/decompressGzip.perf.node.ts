import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { compressGzip, type CompressLevel } from './compressGzip'
import { decompressGzip, isGzipCompressed } from './decompressGzip'
import { createJsonBytes } from './-test/createJsonBytes'

describe('decompressGzip perf', () => {
  // Each measured call decompresses this many different files, as the callers decompress different values
  const FILES_COUNT = 16
  // A call of isGzipCompressed lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100

  function createDecompressCall(minLength: number, level: CompressLevel) {
    // The inputs in the form that the callers give: the files that compressGzip makes of the values of a cache
    const files: Uint8Array[] = []
    for (let i = 0; i < FILES_COUNT; i++) {
      files.push(compressGzip(createJsonBytes(i, minLength), { level }))
    }
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = decompressGzip
    return () => {
      let length = 0
      for (let i = 0; i < FILES_COUNT; i++) {
        length += target(files[i]).length
      }
      return length
    }
  }

  function createIsGzipCompressedCall(data: Uint8Array) {
    const target = isGzipCompressed
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        if (target(data)) {
          count++
        }
      }
      return count
    }
  }

  it('decompressGzip on files of JSON texts of about 100 bytes at level 6 and of about 10000 bytes at the levels 6 and 0, and isGzipCompressed on a file and on a text', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createDecompressCall(100, 6),
        createDecompressCall(10000, 6),
        createDecompressCall(10000, 0),
        createIsGzipCompressedCall(
          compressGzip(createJsonBytes(0, 100), { level: 6 }),
        ),
        createIsGzipCompressedCall(createJsonBytes(0, 100)),
      ],
    })
    console.log(
      '[test][decompressGzip] measured files of the levels 6 and 0, and both results of isGzipCompressed' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [73496 +/- 3803, 2278537 +/- 70239, 82491 +/- 3426, 522 +/- 102, 333 +/- 102]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [8192 +/- 0, 48672 +/- 0, 8704 +/- 0, 0 +/- 0, 0 +/- 0]
  })
})
