/**
 * Like the object that Promise.withResolvers returns: a promise with the functions that resolve and reject it, also
 * in environments without that method
 */
export class ManualPromise<T = void> {
  readonly promise: Promise<T>
  readonly resolve: (value: T | PromiseLike<T>) => void
  readonly reject: (reason?: unknown) => void

  constructor() {
    // The Promise constructor calls the executor synchronously, so resolvePromise and rejectPromise
    // are set before the fields take them
    let resolvePromise!: (value: T | PromiseLike<T>) => void
    let rejectPromise!: (reason?: unknown) => void
    this.promise = new Promise<T>((resolve, reject) => {
      resolvePromise = resolve
      rejectPromise = reject
    })
    this.resolve = resolvePromise
    this.reject = rejectPromise
  }
}
