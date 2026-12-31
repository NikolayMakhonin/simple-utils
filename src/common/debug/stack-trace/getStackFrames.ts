/**
 * Gives the stack of `new Error()` without the line that V8 writes before the frames. So the first line is the frame of
 * the function that has created the error, and the frames of its callers follow
 */
export function getStackFrames({ stack }: Error): string {
  // By its type, the stack is a string. But Error.prepareStackTrace of V8 can give any value
  if (typeof stack !== 'string') {
    return ''
  }
  // The frames of V8 look like "    at ...". The line before them differs, because an app can have a tool that writes
  // the stacks, such as source-map-support. Firefox and Safari write only frames, in another form
  const start = stack.indexOf('\n    at ')
  return start < 0 ? stack : stack.substring(start + 1)
}
