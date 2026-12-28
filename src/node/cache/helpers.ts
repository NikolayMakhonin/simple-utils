/**
 * A handler for an error of a file operation, for example for the method catch of its promise. It gives undefined if the
 * error says that a file or a folder does not exist, and throws every other error again
 */
export function ignoreMissing(error: unknown): undefined {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw error
  }
}
