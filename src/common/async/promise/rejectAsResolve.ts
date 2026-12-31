// A class instead of an object literal, because its then() lies in the prototype.
// The JIT compiler of WebKit in Safari 26.2 to 26.4 overlooks a then() that lies in the object itself.
// With an object literal, the compiled code fulfilled promises with that object instead of rejecting them
// see: https://github.com/WebKit/WebKit/commit/78c04ea7a1bc88f883951d5b5a1ad75dd4676e4e
class ThenableRejected implements PromiseLike<never> {
  readonly #reason: unknown

  constructor(reason: unknown) {
    this.#reason = reason
  }

  /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-non-null-assertion -- By the type
     PromiseLike, the method then() has to return a PromiseLike, and its argument reject can be missing. But a promise
     that is resolved with this object always passes both arguments and ignores what then() returns */
  then(_: unknown, reject?: null | ((reason: unknown) => unknown)): any {
    void reject!(this.#reason)
  }
  /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-non-null-assertion */
}

// see: https://stackoverflow.com/questions/72727907/promise-reject-is-very-slow-on-node-js-18
// see: https://github.com/nodejs/node/issues/43655
// see: https://github.com/nodejs/node/pull/52108
/**
 * Rejects a promise with `reason`, as the function reject of its executor does, but by the function resolve of the
 * executor. It resolves the promise with an object whose then method rejects.
 * In Node.js 20.0 to 20.14, 21, 22.0, and 22.1, very many promises that reject before they have a handler block the
 * process: 30,000 of them for 2 to 3.5 s. With this function, a promise rejects only after the code that has created it
 * could add a handler. Browsers do not have this defect
 */
export function rejectAsResolve(
  resolve: (value: PromiseLike<never>) => void,
  reason?: unknown,
) {
  resolve(new ThenableRejected(reason))
}

// see: https://stackoverflow.com/questions/72727907/promise-reject-is-very-slow-on-node-js-18
// see: https://github.com/nodejs/node/issues/43655
// see: https://github.com/nodejs/node/pull/52108
/**
 * Gives a promise that rejects with `reason`, as Promise.reject(reason) does, but resolves this promise with an
 * object whose then method rejects.
 * In Node.js 20.0 to 20.14, 21, 22.0, and 22.1, very many calls of Promise.reject block the process: 30,000 of them for
 * 2 to 3.5 s. With this function, the promise rejects only after the caller could add a handler. Browsers do not have
 * this defect
 */
export function promiseRejected(reason?: unknown): Promise<never> {
  return Promise.resolve(new ThenableRejected(reason))
}
