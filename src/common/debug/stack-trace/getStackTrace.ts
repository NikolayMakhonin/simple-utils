import { getStackFrames } from './getStackFrames'

/**
 * Gives the stack trace of the code that calls it, like new Error().stack, but without the first line that names the
 * error. The first frame is that of the caller. In an engine whose errors have no stack, it gives an empty text
 */
export function getStackTrace(): string {
  const frames = getStackFrames(new Error())
  // The first frame is getStackTrace itself, so the result starts with its caller
  const frameEnd = frames.indexOf('\n')
  return frameEnd < 0 ? '' : frames.substring(frameEnd + 1)
}
