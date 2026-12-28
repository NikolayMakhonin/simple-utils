import { type ConverterAsync } from './types'
import {
  compressGzipSync,
  type CompressGzipOptions,
} from 'src/common/gzip/compressGzipSync'
import { decompressGzipSync } from 'src/common/gzip/decompressGzipSync'

/**
 * Creates a converter that compresses bytes by gzip and decompresses them. Without options, the converter changes
 * nothing: both functions give the bytes that they get
 */
export function createConverterBufferToGzip(
  options: CompressGzipOptions | null | undefined,
): ConverterAsync<Uint8Array, Uint8Array> {
  if (options == null) {
    return { to: o => o, from: o => o }
  }
  return {
    to: bytes => compressGzipSync(bytes, options),
    from: bytes => decompressGzipSync(bytes),
  }
}
