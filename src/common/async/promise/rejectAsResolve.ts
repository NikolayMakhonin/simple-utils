function thenableRejected(reason?: unknown): PromiseLike<never> {
  /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-non-null-assertion -- The promise that
     adopts this thenable calls its then with both of its resolving functions and ignores the result, while PromiseLike
     types then as returning a PromiseLike and onrejected as optional */
  return {
    then(_, reject): any {
      void reject!(reason)
    },
  }
  /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-non-null-assertion */
}

// see: https://stackoverflow.com/questions/72727907/promise-reject-is-very-slow-on-node-js-18
// see: https://github.com/nodejs/node/issues/43655
/**
 * Like reject(reason) of a promise executor, but resolves the promise with a thenable that rejects,
 * to prevent the GC hang of Node.js on mass rejections;
 * fixed in Node.js >=20.15.0, browsers are not affected
 */
export function rejectAsResolve(
  resolve: (value: PromiseLike<never>) => void,
  reason?: unknown,
) {
  resolve(thenableRejected(reason))
}

// see: https://stackoverflow.com/questions/72727907/promise-reject-is-very-slow-on-node-js-18
// see: https://github.com/nodejs/node/issues/43655
/**
 * Like Promise.reject(reason), but resolves the promise with a thenable that rejects,
 * to prevent the GC hang of Node.js on mass rejections;
 * fixed in Node.js >=20.15.0, browsers are not affected
 */
export function promiseRejected(reason?: unknown): Promise<never> {
  return Promise.resolve(thenableRejected(reason))
}
