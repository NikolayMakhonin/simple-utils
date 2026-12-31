# Migration guide

This guide lists only the changes after which your code still compiles and passes the type check, but works differently. Search it for the names of the functions and classes that you use, and check the places of your code that use them.

## From version 4.0.2 or 5 to 6

What this section says about version 5 is also true for version 4.0.2. Some of the functions and classes, such as `dateSyncStart`, do not exist in version 4.0.2. If you update from this version, skip what the guide says about them.

### `getNormalizedObject`

The returned object has its keys in the same order as the object that you pass, also in nested objects. Version 5 sorted the keys. If two objects that differ only in the order of their keys must give the same JSON text, turn the sorting on:

```ts
JSON.stringify(getNormalizedObject(data, { sortKeys: true }))
```

`getJsonKey` and `getHashKey` sort the keys themselves, as in version 5.

### `urlGetString`, `urlGetBoolean`, `urlGetInt`, `urlGetFloat`

These functions find a parameter of the URL only by its exact name. In version 5 `someName` also found `SOMENAME` and `some-name`, because version 5 compared the names in lower case and without characters such as `-` and `.`. To find such names too, pass `looseNames`:

```ts
urlGetString('someName', { urlOrParams: url, looseNames: true })
```

If the URL has the parameter several times, such as `?name=1&name=2`, they take its last value. Version 5 took the first one. If you need the first one, take it from `urlGetStrings`, which returns all values as texts:

```ts
const text = urlGetStrings('name', { urlOrParams: url })?.[0]
const number = urlParamToInt(urlGetStrings('count', { urlOrParams: url })?.[0])
```

### `urlGetInt`, `urlGetFloat`, `urlParamToInt`, `urlParamToFloat`

For some texts these functions now return `null`, while version 5 returned a number:

- All four functions, for a text that is not entirely a number. For `10px` version 5 returned 10, and for `1,5` it returned 1.
- `urlGetInt` and `urlParamToInt`, for a number with a fraction, such as `1.5`. Version 5 returned 1.
- `urlGetInt` and `urlParamToInt`, for an integer that is too large for JavaScript to hold exactly, such as `9007199254740993`. Version 5 returned a rounded number.
- `urlGetFloat` and `urlParamToFloat`, for `Infinity` and for a number that is too large for JavaScript, such as `1e1000`. Version 5 returned `Infinity`.

If you need the same number as version 5 returned, get the text with `urlGetString`, and pass it to `parseInt(text, 10)` or to `parseFloat(text)`.

### `createUniquePseudoRandom`

The numbers come in another order than in version 5, also for the same `count` and `startFrom`. If you pass no `count`, it is 1073741823. In version 5 it was 268435446.

If you have saved the last number of a sequence of version 5 to continue it later, do not pass this number as `startFrom`. The new order would give numbers again that this sequence has already given. Continue it as version 5 did, with the `count` of this sequence, which is 268435446 if you passed none:

```ts
nextNumber = (lastNumber + 1073741789) % count
```

### `Random`

`clone()` of a `Random` with a seed now returns a copy that goes on from the same place: its next numbers are the same as the next numbers of the original. In version 5 the copy started again from the first number of the seed. If you need a copy that starts from the first number, create a new `Random` with the same seed:

```ts
new Random(rnd.seed)
```

### `min`, `max`, `minMax`, `numberMod`

These functions throw if one of the numbers that you pass is `NaN`. Version 5 returned `NaN`. If your code checks the result for `NaN`, check the number before the call instead:

```ts
const value = parseFloat(text)
const percent = Number.isNaN(value) ? null : minMax(value, 0, 100)
```

`minMax(value, lowest, highest)` also throws if `lowest` is greater than `highest`. Version 5 returned `highest`. For example, `minMax(index, 0, items.length - 1)` throws if `items` is empty, so do not call it for an empty list.

`numberMod(value, mod)` also throws if `value` is infinite, or if `mod` is not a finite number greater than 0. Version 5 returned a number or `NaN`.

### `convertTimeZone`

What you have to do depends on the date that you pass:

- If it is a real moment, such as `new Date()`, change nothing. The result is correct. In version 5 it could be an hour off near the start and the end of summer time.
- If it holds a time that a person typed, convert it in two steps, through `UTC`. In one step, the result can be an hour off near the start and the end of summer time. That was so in version 5 too, but at other hours, so a time that came out right in version 5 can now come out wrong.

For example, a person types 01:30 on March 10, 2024 for New York, and you keep it as a date whose UTC time is 01:30. These are the two steps to the time in Kyiv:

```ts
const typedDate = new Date('2024-03-10T01:30:00Z')
const moment = convertTimeZone(typedDate, 'America/New_York', 'UTC')
const dateInKyiv = convertTimeZone(moment, 'UTC', 'Europe/Kiev')
```

The UTC time of `dateInKyiv` is 08:30, which is the right time in Kyiv. The UTC time of the result in one step, `convertTimeZone(typedDate, 'America/New_York', 'Europe/Kiev')`, is now 07:30, which is wrong. In version 5 it was 08:30.

### `TaskRepeated`, `createTaskRepeated`, `createTaskRepeatedThrottled`, `withRetry`

The task repeats only if your strategy gives a delay. In two cases the repetition now ends, while version 5 repeated the task at once:

- `repeatStrategy` returns nothing, or an object without `delay`.
- `delay` is a function, and this function returns nothing, or an object without `delay`.

If the task has to repeat at once, set `delay: -1`, or return `-1` from the function:

```ts
repeatStrategy: () => ({
  delay: async () => {
    await waitForNextMessage()
    return -1
  },
})
```

The `status` that `repeatStrategy` gets counts only the executions of the current repetition. In version 5 its counters, such as `totalStarts`, also counted the executions of earlier repetitions of the same task. If your strategy subtracts them, remove the subtraction.

`run({ immediate: true })` only removes the wait before the next execution. If the strategy stops or skips this execution, your function is not called. If the repetition ends without any execution, `run()` rejects. Version 5 called your function once in any case.

### `createTaskRerun`, `createTaskThrottled`, `createTaskRepeated`, `createTaskRepeatedThrottled`, `TaskWithRerun`, `TaskThrottled`, `TaskRepeated`, `withRetry`

Each of the functions `createTask...` returns an object with several tasks. This entry concerns three of these tasks: `rerun`, which is a `TaskWithRerun`, `throttled`, which is a `TaskThrottled`, and `repeated`, which is a `TaskRepeated`.

- If you call `run()` of `rerun` or `repeated` while the task runs, your function is now called at least once after this call, unless your strategy stops the repetition. In version 5 such a call only waited for the run in progress and returned its result. If you only want to wait, call `waitIdle()`.
- If you abort `throttled` or `repeated`, by `abort()` or by the option `abortSignal`, their `run()` now rejects with the reason of the abort. `withRetry` does the same if its `abortSignal` aborts. In version 5 they could instead return the last result, or reject with the last error of your function.
- `abort()` of `repeated` ends the repetition. In version 5 the next execution started at once. If you want to abort only the execution in progress, call `abort()` of the task `base`, which `createTaskRepeated` returns too.
- `waitIdle()` of `throttled` also waits for the planned execution, and `waitIdle()` of `repeated` waits until the repetition ends. In version 5 they waited only for the execution in progress. If the repetition has no end, `waitIdle()` now waits until you call `abort()`. If you want to wait only for the execution in progress, call `wait()`.

### `createTaskThrottled`, `createTaskRepeatedThrottled`, `TaskThrottled`

This entry concerns every `TaskThrottled`. The object that the two functions return holds one too, as `throttled`. With `throttleTime: 5000`, for example, this task now calls your function 5 seconds after the last call of `run()`. So every further call within these 5 seconds puts your function off. If the last call comes while your function runs, the 5 seconds begin when your function has ended. In version 5, the first call of `run()` called your function at once, and as long as further calls came, your function was called every 5 seconds. So check two things:

- If your function has to run at once, for example when the user closes the page, call `run({ immediate: true })`. Without `immediate`, a single call also waits for 5 seconds. So code after `await throttled.run()` goes on 5 seconds later than in version 5.
- If calls can keep coming for a long time, for example while the user types, pass `throttleTimeMax` too. Without it, your function runs only after the calls have stopped. With `throttleTimeMax: 60000`, it runs at the latest a minute after the first of these calls. In version 5, this option had no effect if it was greater than `throttleTime`.

### `withRetry`

This entry concerns only calls without `repeatStrategy`:

- The `abortSignal` that your function gets now aborts as soon as your function has ended. In version 5 your function got the signal that you pass to `withRetry`, and this signal did not abort at the end. So if your function hands its signal to something that must live on after the call, for example to an open connection, hand over your own signal instead, the one that you pass to `withRetry`.
- If your function fails, its error is now also written to the console, by `console.error`, or by `console.log` if it is an `AbortError`. In version 5 nothing was written. If you do not want the error in the console, pass `logFuncError: () => false`.

### `createTask`, `createTaskRerun`, `createTaskThrottled`, `createTaskRepeated`, `createTaskRepeatedThrottled`, `withRetry`

The `abortSignal` that your function gets aborts when the function has ended. If a callback that your function has subscribed to this signal throws at that moment, `run()` now returns the result of your function all the same, and the error is written to the console by `console.error`. In version 5 `run()` rejected with this error, and a retry strategy called your function again, although it had succeeded. With `withRetry`, version 5 did so only in calls with `repeatStrategy`. If your code has to learn of such an error, catch it inside the callback.

### `mergeRepeatStrategies`, `repeatStrategyRetry`

If several strategies decide the same thing in different ways, the first one that you pass wins. In version 5 it was the last one. So pass the strategy that must override the others first. Strategies decide two things, and this rule applies to each of the two separately:

- The first strategy that returns `stop: true` or `skipRun: true` decides whether the next execution comes. `stop: false` and `skipRun: false` decide nothing. In version 5 they cancelled the `true` of the strategies before them.
- The first strategy that gives a `delay` decides when the task repeats. If its `delay` is a function that returns nothing, the next strategy decides. The `delay` functions after the one that has decided are not called. Version 5 called all of them at the same time.

After a success, and after the last retry, `repeatStrategyRetry` decides nothing. Version 5 ended the repetition there, also if another strategy gave a delay. Now this other delay applies, so the task can repeat without an end, also after a success. If your other strategy only has to wait for something before a retry, put it before `repeatStrategyRetry`, and let its `delay` function return nothing:

```ts
mergeRepeatStrategies(
  // waitForNetwork is your async function. It returns nothing, so repeatStrategyRetry decides the delay after it
  () => ({ delay: waitForNetwork }),
  repeatStrategyRetry({ maxRetries: 3, delays: [1000] }),
)
```

### `escapeRegExp`

In a character class, a hyphen of the text is now a plain hyphen. In version 5 it made a range: a class with `escapeRegExp('a-z')` matched every letter from `a` to `z`, and now it matches only `a`, `-`, and `z`. If you need a range, write it into the pattern without `escapeRegExp`:

```ts
const regExp = new RegExp(`[a-z${escapeRegExp(otherCharacters)}]`, 'u')
```

The function now writes a digit at the start of the text, and each of the characters `` -&!#%,:;<=>@`~ ``, by its code, such as `\x2d` for a hyphen. In JavaScript, a pattern outside of a character class matches the same texts as before. If you give the result to a program with regular expressions of its own, check that it knows this form.

### `formatAny`

Without options, `formatAny` now prints a function only as its name, such as `function save`, and an object of a class only as the name of its class, such as `Item`. Version 5 printed the source of the function and the properties of the object. If you need them, turn them on:

```ts
formatAny(value, { expandFunctions: true, expandClassInstances: true })
```

Delete the options `dontExpandFunctions` and `dontExpandClassInstances`, because `formatAny` now does without options what they did. Two values differ. In version 5 `dontExpandClassInstances` left out the properties of an error, such as `code`, and printed an object whose class has no name only as `Object`. Now both always show their properties.

### `consoleReplace`, `withConsoleReplace`, `consoleIntercept`

These functions now also replace the methods `dir`, `dirxml`, `table`, `group`, `groupCollapsed`, `groupEnd`, `time`, `timeEnd`, `timeLog`, `count`, `countReset`, and `clear` of the console.

With `consoleReplace` and `withConsoleReplace`, your handler gets the calls of these methods too. Its second argument is the name of the called method, and its first argument holds the original methods. Such a call prints nothing unless your handler calls the original method. So let your handler do this for every method that it does not handle in another way:

```ts
consoleReplace((console, level, args) => {
  if (level === 'log') {
    // Your code for console.log
    return
  }
  console[level](...args)
})
```

With `consoleIntercept`, these methods now print nothing, like `console.log`. If you need one of them, save the original method before you call `consoleIntercept`, for example `const { table } = console`, and call `table(data)`.

### `getNormalizedObject`, `deepCloneJsonLike`, `deepEqualJsonLike`, `deepEqualJsonLikeMap`, `compareJsonLike`, `getJsonKey`, `getHashKey`, `converterJson`, `converterJsonBuffer`, `createConverterJsonGzip`

These functions, and the function `to` of the three converters, throw when they find one of these in your data: an object of a class, such as a `Date` or a `Map`, a function, a symbol, a bigint, `NaN`, or `Infinity`. They still accept `undefined`. Version 5 threw only for a few of these. In most cases it went on, for example:

- The copy that `deepCloneJsonLike` returned held the same `Date` object as your data.
- `getJsonKey` wrote `null` in place of `NaN`.
- `deepEqualJsonLike` returned `false` for two `Date` objects with the same date.
- `converterJson` wrote a `Date` as a text, and its function `from` returned this text.

Convert such values before the call, for example a date with `toISOString()`.

A cache with `createFileCacheOptions` makes its keys with `getHashKey`, so the `input` that you pass to `getOrCreate` must not contain such values either. If you pass your own `converterInput`, this limit does not apply.

Such a cache also no longer keeps a value of your function that contains one of these. `getOrCreate` returns the value, writes a warning to the console, and calls your function again the next time. In version 5 only the first call returned the value itself. Later calls returned what JSON makes of it, for example a text in place of a `Date`. Let your function return a value without them, or pass a `converterValue` that also converts them back.

### Numbers outside of the allowed range

These functions throw if you pass them a number that is not allowed. `NaN` is never allowed. Version 5 checked only a part of these numbers. The list names each function, its number, and what is allowed for it:

- `repeatStrategyRetry`: `maxRetries` - an integer, 0 or greater; `maxTotalTime` - 0 or greater; `jitter` - a finite number, 1 or greater. If the retries have no limit, pass `null` as `maxRetries`, not `Infinity`.
- `createUniquePseudoRandom`: `count` - an integer from 1 to 1073741823; `startFrom` - an integer from 0 to `count - 1`.
- `randomInt`: both bounds - integers.
- `randomItems`: `count` - an integer, 0 or greater.
- `randomBoolean`: the probability - from 0 to 1.
- `randomIndexWeighted`: the length - an integer, 0 or greater.
- `Random`, `getRandomFunc`: the seed - an integer.
- `truncateString`: `maxLength` - 0 or greater. Version 5 took a negative number as 0.
- `formatAny`: `maxDepth`, `maxItems`, `maxStringLength` - 0 or greater. Version 5 took a negative number as 0.
- `delay`, `withTimeout`, `timeoutAbortController`, `workerRequest`, `getDateInetRange`, `dateSyncStart`, the delays of tasks, and `setTimeout` of all clocks, such as `clockReal.time`: the time - at most 2147483647 ms, about 24.8 days. Browsers and Node.js have no timer for a longer time. In version 5 such a timer ended at once.
- `dateSyncStart`: `rangeWidthMaximum` - 1000 ms or greater. No measurement can reach a smaller number, so version 5 repeated the measurement every 10 seconds then, without an end.
- `TimeLimitPool`: `time` - from 0 to 2147483647 ms.
- `waitPageStable`: `stableTime` - less than `timeout`.
- `ClockMock`, `ClockTimeMock`, `waitClockTimeMock`: all times - finite numbers. If you want to run all timers of a mock `clock`, call `await waitClockTimeMock(clock.time)`.
- `ClockMock`, `ClockDateMock`: all dates - integers.
- `Cache`, `createFileCacheOptions`: `totalSize` - two numbers, where the first is 0 or greater and the second is not less than the first. If you set `totalSize`, every size that `getSize` returns - 0 or greater.

### `Pool`, `PoolMult`, `PoolMap`, `PoolWrapper`, `Pools`, `DependentPool`, `TimeLimitPool`, `poolWait`, `poolRunWait`, `poolRunThrow`, `poolsCanHold`, `poolsHold`, `poolsRelease`, `ObjectPool`, `ObjectPoolWrapper`, `objectPoolUse`, `StackPool`

Every count that you pass to them must be an integer, 0 or greater. For any other count, such as `-1`, `0.5`, `Infinity`, or `NaN`, they throw. Version 5 accepted most of these counts. If you want to take or to release everything, pass the real count: `pool.hold(pool.holdAvailable)` or `pool.release(pool.releaseAvailable)`.

The number that you pass to `allocate` of an `ObjectPool` must also be an integer, 0 or greater. If you want to create as many objects as fit into the pool, call `allocate()` without a number.

`release(objects, start, end)` of `ObjectPool` and `StackPool` throws if `start` or `end` is negative or not an integer, and if `start` is greater than `end`. Without an `end`, the length of `objects` counts as the end. Where `start` was greater than `end`, version 5 released nothing, so do not call `release` there.

### `ObjectPool`, `ObjectPoolWrapper`, `objectPoolUse`

- `getWait(count)` now always gives `count` objects. If fewer are free, it creates the others with your function `create`. Version 5 gave only the free objects, so your code had to create the others, and a new pool gave an empty array. So `create` must now do everything that your code did with a new object after `getWait`, for example log in to a server.
- The method `use` is now the function `objectPoolUse`: write `objectPoolUse({ objectPool, count, func })` in place of `objectPool.use(count, func)`. It calls `create` for all missing objects at the same time. `use` of version 5 waited for each object before it created the next one. If your `create` cannot run several times at once, for example because it looks for a free port, let a `Locker` run it. In this example, `startServer` is your function:

  ```ts
  const locker = new Locker()
  const objectPool = new ObjectPool({
    pool: new Pool(3),
    create: () => locker.lock(startServer),
  })
  ```

- `release` throws if you give back more objects than `objectPool.slots` has held slots. This property had the name `pool` in version 5. Version 5 took back only as many objects as there were held slots, and dropped the others without an error. This happens if you take objects with `get`, because `get` holds no slots. Take them with `getWait` instead, or call `objectPool.slots.hold(count)` before `get`, and call `get` only if `hold` returns `true`. It is not enough to hold slots of the pool that you have passed to the constructor.
- `release(objects, start, end)` frees one slot for each object that you give back. If `end` was greater than `objects.length`, version 5 also freed slots for the indexes without an object. If you hold more slots than you have objects, free the other slots with `objectPool.slots.release(count)`.

### `PriorityQueue`, `poolWait`, `poolRunWait`, `ObjectPool`, `ObjectPoolWrapper`, `objectPoolUse`, `walkPaths`, `createTestE2e`, `createTestE2eVariants`

The calls of these functions, and of the methods of these classes such as `run`, wait in a queue, and you can pass a priority to each call. Calls with the same pool wait in one queue, and so do the calls of one `ObjectPool`. The call with the smallest priority starts first: -1 before 0, and 0 before 1. Calls with equal priorities start in the order in which you made them. All this is the same as in version 5.

What has changed is the priority of a call to which you pass none, or `null`. It is now 0, the same as with `priorityCreate(0)`. In version 5 it was the number of the call in the queue: 1 for the first call, 2 for the second, and so on. The calls to which you passed a priority were counted too.

For example, a queue has already had 100 calls, and you make four more:

```ts
queue.run(a) // The priority is 0 now. In version 5 it was 101
queue.run(b, priorityCreate(-1))
queue.run(c, priorityCreate(0))
queue.run(d, priorityCreate(1))
```

Now they start in the order `b`, `a`, `c`, `d`. In version 5 the order was `b`, `c`, `d`, `a`.

So check every queue where you pass a priority to some calls and no priority to others. If a call without a priority must still start after the others, pass it a priority with a larger number than theirs. In the example, `priorityCreate(2)` for `a` gives the order of version 5 again.

If you create priorities with a parent, also check the queues where some calls get `parent` itself, and others get `priorityCreate(1, parent)`, for example. `parent` counts as `priorityCreate(0, parent)` now, so the calls with `parent` start before the others. In version 5 the number of the call stood in place of this 0, so the calls with `parent` mostly started after the others. If this must stay so, pass `priorityCreate(2, parent)` in place of `parent`.

Nothing has changed for a queue if you pass no priority to any of its calls, or if you pass a priority without a parent to all of them. The one exception is a pool that `walkPaths` uses at the same time, which is `poolFs` by default. In version 5 your other calls with this pool waited as long as calls of `walkPaths` were waiting too. Now they take turns with them.

### `Locker`, `LockerWithId`

For `LockerWithId`, everything below applies to calls with the same id.

`lock(func)` always runs `func` after the end of every earlier call. If `func` itself calls `lock` of the same locker, this inner call waits until `func` has ended. So if `func` waits for the inner call, neither of them ever ends. Version 5 ran the inner call at once if it came before the first `await` of `func`. Inside `func`, call the other function directly, without `lock`.

`hasQueued` of a `Locker`, and `hasQueued(id)` of a `LockerWithId`, are `true` from the start of `func`. In version 5 they were still `false` while `func` ran up to its first `await`.

Two more changes concern only `Locker`. `LockerWithId` worked this way in version 5 too:

- If `func` rejects and you ignore the promise of `lock`, the error is reported as an unhandled rejection, which ends a Node.js process by default. Version 5 lost the error if no other call was running or waiting at the time of your call. Handle the error, for example `locker.lock(save).catch(console.error)`.
- When `func` ends, the next waiting call starts before your code after `await locker.lock(func)` goes on. In version 5 your code went on first. If something must happen before the next call starts, do it at the end of `func`.

### `toLazyFunc`

`toLazyFunc(func)` returns a function that calls `func` once and then keeps its result. If the promise of `func` rejects, the next call of the returned function now calls `func` again. In version 5 it did not call `func` again, and every later call rejected with the first error. If `func` must never be called a second time, use `Lazy`:

```ts
const lazy = new Lazy({ func, persistValue: true, persistError: true })
const value = await lazy.run()
```

### `withTimeout`

`withTimeout` rejects as soon as the timeout has passed or the signal is aborted, also if your function does not stop. In version 5 it waited until your function ended, and returned its result. Now your function still runs to its end after the rejection, but nobody gets its result. So make your function stop when the signal that it gets is aborted. If it cannot stop, let it close or delete at its end everything that it has opened or created, because your other code does not get its result any more.

### `withTimeout`, `timeoutAbortController`, `workerRequest`, `getDateInetRange`, `dateSyncStart`

If a timeout passes, its error is now a `TimeoutError`. In version 5 it was an `AbortError`, the same class as after an abort. So look at every place where your code checks `error instanceof AbortError`. If this place must also handle a timeout, check for a `TimeoutError` too:

```ts
try {
  await withTimeout(signal => loadUser(signal), { timeout: 10000 })
} catch (error) {
  if (error instanceof TimeoutError) {
    // The server did not answer within 10 seconds
  }
}
```

`dateSyncStart` passes this error to your `onMeasure`.

`SUPPRESS_ABORT_ERROR` does not drop a `TimeoutError`. So after a timeout, `promise.catch(SUPPRESS_ABORT_ERROR)` now rejects.

If your function in a task, for example in `createTaskRepeated`, fails with a `TimeoutError`, the task writes it with `console.error`. In version 5 the task wrote the `AbortError` of a timeout with `console.warn`, or not at all if you passed `logLevel: LogLevel.error`. If you do not want to see timeouts in the console, let `logFuncError` return `false` for them:

```ts
logFuncError: error => (error instanceof TimeoutError ? false : null)
```

### `dateSyncStart`

If your `save` or `onMeasure` throws an error, the next measurement comes when it would have come without the error. After a successful measurement, this is an hour later. In version 5 it was a second later. So if your `onMeasure` throws on purpose, to measure again soon, start the sync anew instead, which measures at once:

```ts
let stop = dateSyncStart(options)

// Call this in onMeasure in place of the throw
function measureAgain() {
  setTimeout(() => {
    stop()
    stop = dateSyncStart(options)
  }, 1000)
}
```

### `getDateInet`, `getDateInetRange`, `dateSyncStart`

If you pass an empty text as `url`, for example from a setting that nobody has filled in, `getDateInet` and `getDateInetRange` now fail with an error, and so does every measurement of `dateSyncStart`. In version 5 an empty text meant the default address. If your setting can be empty, pass `null` in its place:

```ts
const date = await getDateInet({ url: settings.timeUrl || null })
```

### `withAbortSignal`, `delay`

These changes concern calls with a signal that is already aborted at the time of the call.

`withAbortSignal` throws the reason of the signal and calls neither `func` nor `onAbort`. Version 5 called `onAbort` before the throw. If `onAbort` closes or deletes something, create it inside `func`, so that nothing is left open when `onAbort` is not called.

`delay` rejects with the reason of the signal, whatever time you pass. In version 5 it resolved if the time was 0, negative, `null`, or `undefined`.

### `ClockMock`, `ClockDateMock`

The date of a mock clock is now always a whole number of milliseconds, like `Date.now()`. In version 5 it had a fraction when the time of the clock had one, for example inside a timer of 16.6 ms:

```ts
const clock = new ClockMock()
clock.time.setTimeout(() => {
  // Version 5: 16.6. Now: 16
  console.log(clock.date.value())
}, 16.6)
await waitClockTimeMock(clock.time)
```

If your test expects such a date, round it down.

### `waitClockTimeMock`

`waitClockTimeMock` runs the timers of a mock clock one by one, and lets your other code run before each of them. So what a timer starts in microtasks, such as the code after an `await`, runs before the next timer, also if both timers are due at the same time. Browsers and Node.js do the same with real timers. Version 5 ran all timers that are due at the same time one after another, and the microtasks of all of them after that:

```ts
const clock = new ClockMock()
for (const name of ['first', 'second']) {
  clock.time.setTimeout(() => {
    console.log(`${name} timer`)
    void Promise.resolve().then(() => console.log(`${name} microtask`))
  }, 100)
}
await waitClockTimeMock(clock.time)
// Now: first timer, first microtask, second timer, second microtask
// Version 5: first timer, second timer, first microtask, second microtask
```

So a test in which several timers are due at the same time can now take another course, the one that it takes with real timers. For example, if two such timers each add a call to a `PriorityQueue` that is free, the call of the first timer now starts first, unless you limit the wait by `awaitsPerIteration`. In version 5 the call with the smaller priority started first, because both calls were in the queue before either of them started. Check what such tests expect. Two more things have changed:

- If you pass a promise, the wait ends when this promise settles. A timer that is due at the same time as the timer that settles the promise, and that was set after it, now stays in the clock. Version 5 ran it before the wait ended. If your test needs this timer, call `await waitClockTimeMock(clock.time)` after the wait.
- With the option `timeout`, every timer that is due by the end of this time runs, also a timer that your code sets for this moment during the wait. Version 5 left such a timer in the clock. With `timeout: 0`, the timers that are due at once now run, while version 5 ran no timer.

### `Subject`, `Derived`

- `subscribe` can call your listener with the last value before it returns. If the listener throws an error then, `subscribe` throws this error, as in version 5. But now the listener is not subscribed after that. In version 5 it got the later values all the same. If your code catches the error of `subscribe` and needs the later values, catch the error inside the listener instead.
- A new value goes to the listeners one after another. If one of them changes something, so that this value is out of date, the listeners after it that you have subscribed with `invalidate`, the second argument, no longer get this value. They get only the next one. In version 5 they got both. For example, `total` is a `Derived` of a count and a price. It gives 100, and its first listener then lowers the price. The second listener, subscribed with `invalidate`, gets only the new total, 80. If a listener needs every value, subscribe it without `invalidate`.
- If you pass `hasLast: true`, the value `last` comes back after all listeners have left. The next listener then gets `last` at once, like the very first one. This concerns each `Derived` without `dontAutoClear: true`, and each `Subject` with `autoClear: true`. In version 5 `last` did not come back. For example, if nobody else listens to `derived`, each call of `waitObservable(derived)` now resolves with `last`. In version 5 only the first call did. If you need a computed value and `last` is `null`, call `waitObservable(derived, value => value !== null)`.
- If you pass `hasLast: true` to a `Subject` without `emitLastEvent`, or to a `Derived` with `dontEmitLastEvent: true`, a new listener gets `last` at once only as long as no value has come. After the first value, it gets nothing at once, only the values that come later. In version 5 it always got `last` at once, also after newer values. If a new listener needs the newest value, pass `emitLastEvent: true` to the `Subject`, or leave `dontEmitLastEvent` out. If each new listener needs `last`, call the listener with it yourself before you subscribe it.

### `Derived`

These changes concern a `Derived` whose function gives its values by `emit`, its second parameter:

- `emit`, `update`, and `invalidate` belong to one call of your function. As soon as a source changes or the last listener leaves, they do nothing any more. In version 5 they went on working. This matters if your function does something only when it is called for the first time. For example, it opens a connection then, and passes all later messages to the `emit` of this first call. Now these messages get lost after a source has changed. So open the connection in each call, and close it in the function that you return.
- With `dontAutoClear: true`, the kept value counts as out of date as soon as all listeners have left. If another `Derived` depends on this one and gets a new listener after that, it waits until your function emits again. In version 5 it computed from the kept value at once. If its listeners need a value at once, pass `dontAutoClear: true` to this other `Derived` too.

### `Subject`, `Derived`, `combineAbortSignals`, `AbortControllerReusable`

If a listener throws an error, `emit` throws this error, as in version 5. But now it calls the listeners after this one first. In version 5 they did not get the value. A `Derived` listens to its sources in the same way: if its function throws, the other listeners of the same source now get the new value too. The same goes for the callbacks of a signal that `combineAbortSignals` returns, and for the callbacks that you pass to `subscribe` of an `AbortControllerReusable`, when their signal aborts. So check two things:

- A listener of yours throws to keep a value from the listeners after it. They get the value now. Check the value before you call `emit` instead.
- Your code catches the error of `emit` or of `abort`, and checks its class or reads its message. If several listeners throw, this error is now an `AggregateError`, and its property `errors` holds their errors. In version 5 it was the error of the first of them.

### `getStackTrace`

The first line of the result shows the place in your code that called `getStackTrace`. In Node.js and in Chrome and other Chromium browsers, version 5 returned one more line before it, with `getStackTrace` itself. If your code removes this line, stop removing it.

### `fixStackTrace`

`fixStackTrace(func)` returns a function that calls `func`. If `func` throws a value that is not an `Error`, for example a text, the returned function now throws the same value. In version 5 it threw a new `Error`, with the text of the value as its message. So if your code catches this error and reads `error.message`, or checks `error instanceof Error`, let `func` throw an `Error`.

If `func` returns a promise, the returned function now gives you another promise with the same result. In version 5 it gave you the promise of `func` itself. This matters in two cases:

- Your code compares the promise with another one, or uses it as a key, for example of a `Map`. Take the promise that the returned function gives you in all these places.
- Your code handles an error only at the promise of `func`, and ignores the other one. If the promise of `func` rejects, the other one rejects too. This is then reported as an unhandled rejection, which ends a Node.js process by default. Handle the error of the other promise too.

### `createWorkerConnectPool`, `createWorkerFunctionClient`, `createWorkerFunctionServer`

Each worker of a pool now runs only one call at a time. If all `maxCount` workers are in use, the next call waits until one of the running calls ends. In version 5 a worker could run several calls at the same time. This matters in two cases:

- A call stays open for a long time, for example because your code sends it events and ends it later. It keeps its worker until it ends. If your code waits for another call of the same pool in the meantime, and such open calls keep all workers, it waits forever. So end the open call first, or give the open calls a pool of their own.
- The function of a call mostly waits, for example for an answer from the internet. In version 5 many such calls ran side by side in one worker. Now they run one after another, so together they take much longer. If you need them side by side, raise `maxCount`.

The pool of `createWorkerConnectPool` ends a worker in three cases in which version 5 kept it:

- You abort a call by its signal while the worker runs it. The function of the call stops in the middle of its work, so it does not close or delete what it has opened or created, and the call rejects. In version 5 a function that ignored its signal ran to its end, and its call returned the result.
- Something throws in the worker, and nothing catches the error. The call that the worker runs at this moment rejects with a `WorkerError` that contains the text of this error. In version 5 it could wait without end.
- A listener of the events of a call throws while the worker still runs the function of this call. This can be your listener of the call, or a listener that the function has added to its `eventBus`. The call rejects with this error, and the function stops in the middle of its work, as at an abort.

The next call can then get a new worker. So check two things. A function in a worker must not need what earlier calls have left in the variables of the worker. And `createWorker` must create a new worker every time, because the pool can call it again with the same index.

In Node.js, an error that nothing catches in the worker now also ends a worker that you connect without the pool. In version 5 this worker went on running. Create a new worker after the `error` event of the old one.

If the signal of a call is already aborted at the time of the call, the call rejects with the reason of the signal. In version 5 it rejected with a `WorkerError` of the type `closed`.

The method `emit` of a call does nothing after the call has ended. In version 5 it threw a `WorkerError`. If this error has stopped your code, for example a loop that sends the parts of a file, check `call.abortSignal.aborted` before each `emit` instead.

### `WorkerNode`, `createWorkerVite`, `createWorkerFunctionClient`

These errors now come to your code as a `WorkerError`, whose property `cause` holds the error itself. In version 5 your code got the error itself:

- An error that nothing catches in a worker thread of Node.js. The listeners of the event `error` of the worker get it, and `createWorkerVite` rejects with it if your script throws while it loads.
- An error about a message that cannot be read in Node.js. The listeners of the event `messageerror` of the worker get it.
- An error that your own function `connect` throws, if you pass one to `createWorkerFunctionClient`. The call rejects with it.

If your code checks the class of such an error, its message, or another property, let it check `error.cause` instead. For example, a thread that runs out of memory gives `ERR_WORKER_OUT_OF_MEMORY` as the `code` of `error.cause`, and no longer as `error.code`.

In version 5, the listeners of a worker thread also got a second error after such an error, a `WorkerError`, when the thread had ended. Now they get only the first one. If your code starts a new worker at the second error, let it do so at the first one.

### `workerServerStart`

If you call this function in a page, and not in a worker, the page now serves only its own window and other windows of the same origin. If any other window asks for a connection, the page ignores it and writes a warning to the console. In version 5 the page served every window, also one of another site. If your page has to serve a window of another origin, listen to the event `message` of the page yourself, check `event.origin`, and pass `event.data.messagePort` to the function that `createWorkerFunctionServer` returns.

### `match`, `check`, `checkFunc`

If a matcher throws an error, these functions now throw this error too, also if the matcher is inside another one, such as `matchNot`, `matchOr`, or `matchArrayIncludes`. For example, the function that you pass to `matchCustom` throws if it reads a property of `null`. In version 5 the error of an inner matcher counted as a mismatch. So with `null` as `user`, this check passed in version 5, and now it throws a `TypeError`:

```ts
check(user)(
  matchOr(matchCustom('id', (o: User) => o.id > 0), matchNullish()),
)
```

Let your function check the value first, for example `(o: User | null) => o != null && o.id > 0`.

If you call `match` yourself, version 5 returned `result: null` and the error in `error`. So if your code must go on after such an error, for example because it waits until a value is ready, catch the error now.

`check` no longer writes its report to the console. The report is the message of the error that `check` throws. If your code catches this error, print its message yourself.

### The methods `name` and `set` of matchers

These methods, for example of `matchInt()`, now return a new matcher. The matcher on which you call them stays as it is. In version 5 they changed this matcher and returned it. So a call whose result you do not use has no effect any more:

```ts
const matcher = matchInt()
matcher.set({ min: 1 })
check(0)(matcher) // Passes now. In version 5 it threw an error
```

Use the matcher that the method returns, for example `const matcher = matchInt().set({ min: 1 })`. If you already use the result of each call, as in `matchInt().name('Id')`, you have nothing to change.

### `Matcher`

This concerns only a class of your own that extends `Matcher`. If a matcher is created without options, `this._args` is now an empty object. In version 5 it was `undefined`. So check the option itself, for example `this._args.pattern == null` in place of `this._args == null`.

If your class has a private field with `#`, the new matcher that `name` or `set` returns does not have this field. So your class throws a `TypeError` when it reads the field there. Use a normal field instead, for example with `private`.

### `matchNumber`, `matchRange`, `matchRangeDate`, `matchOr`, `matchOrPipe`, `matchUuid`

- `matchNumber()` without options no longer matches a number with a fraction, such as 1.5. If it must match, call `matchNumber({ float: true })`.
- `matchRange` matches an array `[from, to]` of two integers of any size, and applies its options `min`, `max`, and `float`. Version 5 ignored these options and matched only an array of two dates in milliseconds, each at most 10 years before or after the call. If you check dates, use `matchRangeDate`.
- `matchRangeDate` matches only dates from the start of 2020 to 15 minutes after the call. Version 5 matched dates up to 10 years before or after the call. If you need other dates, pass `{ common: { min, max } }`.
- `matchOr` and `matchOrPipe` match nothing if you pass no expected values, for example with an empty list in `matchOr(...list)`. In version 5 they matched every value.
- `matchUuid` matches only a text that is a UUID and nothing else. Version 5 also matched some longer texts, such as a UUID followed by other characters.

### `exec`

If the command starts a program and leaves it running in the background, `exec` now waits until this program ends too, because the program can still write to the output of the command. Version 5 waited only for the command. If you do not want to wait for the program, redirect its output, for example `start-server > server.log 2>&1 &` in a Linux shell. If you do not need the output of the command either, pass `{ stdio: 'ignore' }` to `exec`.

If the exit code of the command is not 0, `exec` rejects with an `ExecError`. Its message is `[exec] command (...) exited with code 3`, followed by the output of the command. In version 5 the message was `[exec][exit] code: 3`. If your code reads the exit code from the message, take it from the property `code` instead:

```ts
if (error instanceof ExecError && error.code === 3) {
  // Your code for this exit code
}
```

### `walkPaths`

If one of the `paths` does not exist, `walkPaths` rejects with an `ENOENT` error. Version 5 skipped this path. If you want to skip it, return `true` from `handleError`:

```ts
walkPaths({ paths, handleError: error => error.code === 'ENOENT' })
```

With `walkLinks: true`, `walkPaths` calls `handlePath` once for each link, and `stat` is that of the link itself. Version 5 made two calls for a link, the first one with the `stat` of the file or folder to which the link leads. So if your `handlePath` handles only items with `stat.isFile`, it now misses the files to which links lead. Handle these links too:

```ts
const isLinkToFile =
  stat.isSymbolicLink && itemStat.countFiles === 1 && itemStat.countDirs === 0
```

`stat.mtimeMs` and `maxFileDateModified` are whole milliseconds. In version 5 they had a fraction, such as `1735100000000.1234`. If you compare them with a date that you stored with version 5, compare with `Math.floor(storedDate)`.

If a file has several hard links, `handlePath` gets each of its paths, and the totals count each of them. pnpm, for example, makes many hard links in `node_modules`. Version 5 took only one of the paths. If you need each file only once, for example to find out how much space the files take on the disk, return `false` for the other paths:

```ts
const ids = new Set<string>()
await walkPaths({
  paths,
  handlePath: ({ stat }) => {
    const id = getFileId(stat)
    const isFirst = !ids.has(id)
    ids.add(id)
    return isFirst
  },
})
```

If your `handlePath` throws an `ENOENT` error because another file does not exist, for example a file with settings, `walkPaths` rejects with this error. Version 5 dropped the error and left the item out of the totals. If the walk should go on after such an error, return `true` for it from `handleError`.

If several walks with the same `pool` run at the same time, more calls of their `handlePath` can run at the same time than the pool has slots. In version 5 each of these calls held a slot of the pool. This also concerns walks without the option `pool`, which use `poolFs`. If the pool must limit these calls, take a slot inside `handlePath`:

```ts
// handleFile does what your handlePath did before
handlePath: ({ path }) =>
  poolRunWait({ pool, count: 1, func: () => handleFile(path) })
```

### `createMatchPath`

If none of your globs includes paths, as in `['!dist']`, the result is now `true` for every path that they do not exclude. With an empty list, it is `true` for every path. Version 5 gave `null` in both cases, so `walkPaths` found nothing. Check two kinds of places in your code:

- The list can be empty, for example because a user has entered no glob. If your code must then do nothing, check the list before the call. This matters most if your code deletes or changes what it finds.
- Your code asks a second function after `null`, for example by `matchIgnored(path) ?? matchWanted(path)`. If the globs of the first function only exclude, the second function is not called any more. Write `matchIgnored(path) && matchWanted(path)` instead.

If you pass `rootDir`, a glob that ends with a slash, such as `build/`, matches only folders. Version 5 ignored the slash, so this glob matched files too. The function that `createMatchPath` returns now has a second argument, which tells whether the path is a folder. Without this argument, a glob with a slash at the end matches only a path that ends with a slash too. So pass the argument, or remove the slash from the glob:

```ts
const matchPath = createMatchPath({ globs: ['build/'], rootDir })
matchPath(path, isDirectory)
```

If you give this function to `walkPaths` as its option `matchPath`, `walkPaths` passes the second argument itself. If you put a function of your own between them, pass both arguments on.

For some folders, the result is now `false`, while version 5 gave `null`. This happens if your globs include some paths, but none of these paths can lie inside the folder. So `walkPaths` need not enter it. The function takes a path for a folder if the second argument is `true`. Without this argument, it does so if the path ends with a slash. If your own code takes `null` as included, for example by `matchPath(path, isDirectory) ?? true`, it now leaves out these folders. Then start your list with the glob `**`. It includes every path inside `rootDir` that no later glob excludes:

```ts
const matchPath = createMatchPath({ globs: ['**', '!dist', 'dist/keep'], rootDir })
```

If a glob with `!` or `^` excludes a folder, and a later glob includes something inside this folder, `walkPaths` now enters the folder and finds what the later glob includes. The result for the folder is `null` then. In version 5 it was `false`, and `walkPaths` left out the folder with everything inside it. So look for lists in which a glob that includes many files stands after a glob that excludes a folder, such as `['!node_modules', '**/*.ts']`. With this list, `walkPaths` now also finds the `.ts` files in `node_modules`. Put the globs that exclude after those that include, here `['**/*.ts', '!node_modules']`.

Everything else in such a folder is excluded now, also if you ask for a single path, or if a walk begins inside the folder. With `['**', '!dist', 'dist/keep']`, `matchPath` gives `false` for `dist/b.ts`, and a walk of `dist/other` finds nothing. In version 5, `!dist` concerned only the folder itself, so the result was `true`, and the walk found the files. If you need these files, pass a list without `!dist`.

Three kinds of globs match other paths than in version 5:

- Parentheses in a name match themselves, so `src/(app)/**` matches the folder `(app)`. In version 5 it matched the folder `app`. If you need that folder, remove the parentheses. A list of variants, such as `*.(js|ts)`, works as before.
- `[!a]` matches every character except `a`, as in git and in shells. In version 5 it matched `a` and `!`. If you need the old meaning, write `[a!]`.
- A `+` after `]`, `}`, or `)` matches itself, so `[0-9]+` matches `5+`. In version 5 it meant one or more, so `[0-9]+` matched `5` and `55`. Write `+([0-9])` instead.

The last two also concern the lines of a file that `loadGlobs` reads. But `+([0-9])` does not work in such a line, because git has no such syntax. Pass the glob with `valueType: 'pattern'` instead.

### `loadGlobs`, `globGitIgnoreToPicomatch`, `globToRelative`

These functions convert the lines of a file such as `.gitignore`. In `loadGlobs` this concerns only globs with `valueType: 'file-contains-patterns'`. Three kinds of lines now match the same paths as in git, while version 5 matched other paths:

- A line with a slash at the start or in the middle, such as `/build` or `src/generated`, matches only this path, counted from the folder of the file. In version 5 `src/generated` also matched in every subfolder, and so did `/build` if the file itself was in a subfolder. If the line must match in every folder, write `**/build` or `**/src/generated`.
- `{`, `}`, `(`, `)`, `|`, and `"` are ordinary characters. In version 5 the line `*.{js,ts}` matched both extensions, and the line `"my folder"` matched `my folder`. Write the two lines `*.js` and `*.ts` instead, and remove the quotes.
- A line that ends with `/**`, such as `dist/**`, matches everything inside the folder, but not the folder itself. In version 5 it matched the folder too. If the folder itself must match, add the line `/dist/`.

`globToRelative(glob, relativePath)` now converts the line itself, also if `relativePath` is empty. So pass the line as it stands in the file. If you call `globGitIgnoreToPicomatch` before `globToRelative`, remove this call.

### `loadGlobs`

The globs in the result have the same order as your list. Version 5 put the globs of all files behind the other globs. For `createMatchPath`, a later glob overrides an earlier one. So if a file with ignored paths stands before a glob such as `**` in your list, this glob now includes the ignored paths again. Put the file behind such globs:

```ts
loadGlobs({
  rootDir,
  globs: [
    { value: '**', valueType: 'pattern', exclude: false },
    { value: '.gitignore', valueType: 'file-contains-patterns', exclude: true },
  ],
})
```

### `Cache`

If the function that you pass to `getOrCreate` returns `null`, the cache now keeps this `null`. Later calls with the same input return it and do not call the function again. In version 5 the function was called every time. This concerns only a cache without a `converterValue`, for example one with a `MemoryStorage`. A cache with `createFileCacheOptions` kept `null` in version 5 too.

If `null` means in your code that there is no value yet, throw an error instead. A cache without `storages.error` does not keep the error, so the next call calls the function again.

If the cache cannot keep the value that your function has returned, `getOrCreate` now returns this value and writes a warning to the console. The next call with the same input calls the function again. This happens, for example, when the disk is full, or when the value alone is larger than `totalSize[1]`. In version 5 `getOrCreate` threw an error, and the value was lost.

If your code calls `getOrCreate` only to fill the cache, it no longer notices that a value is missing. Let it look at the keys of the storage after these calls. Without a `converterInput`, a file cache makes its keys with `getHashKey`:

```ts
const options = createFileCacheOptions({ dir, tmpDir })
const cache = new Cache(options)
for (const input of inputs) {
  await cache.getOrCreate(input, func)
}
const keys = new Set(await options.storages.value.getKeys())
const inputsMissing = inputs.filter(input => !keys.has(getHashKey(input)))
```

### `FileStorage`, `FileStatStorage`, `createFileCacheOptions`

They throw for a key that has no file of its own. This concerns only keys that your own code makes, for example in `converterInput`. The default keys of `createFileCacheOptions` always have a file of their own. There are two cases:

- The file would lie outside of `dir`, for example for the key `../file`. Version 5 read, wrote, and deleted such files. If you need them, choose a `dir` that contains all files.
- The file belongs to another key. For example, the keys `a//b` and `a\b` lead to the file of the key `a/b`. In version 5 these keys shared the file, so a cache could return the value of one input for another. If such inputs mean the same in your code, give them the same key, as in this example. If they mean different things, leave out `converterInput`. The cache then makes the key from a hash of the input.

  ```ts
  converterInput: input => input.replace(/[\\/]+/g, '/')
  ```

If you pass `splitKeyLetters` to `createConverterSubPath`, a key must not contain any slash. In version 5, with `splitKeyLetters: 2` for example, the keys `ab/cd` and `abcd` shared a file.

If you pass a `converterSubPath` of your own to `FileStorage`, its `from` must return the key for the path that `to` has given for this key. Otherwise, `get`, `set`, and `delete` throw. In version 5 these three methods did not call `from`, so they worked, for example, also with a `from` that always returned `null`. `from` gets the path relative to `dir`, with forward slashes and without a slash at the start:

```ts
converterSubPath: {
  to: key => `${key}.bin`,
  from: subPath => (subPath.endsWith('.bin') ? subPath.slice(0, -4) : null),
}
```

### `createConverterSubPath`

If your `prefix` begins with a slash, such as `/p/`, the path that `to` returns no longer begins with it. For the key `a`, it is now `p/a`. In version 5 it was `/p/a`. A `FileStorage` keeps its files in the same place as before. But if your own code joins this path to another text, add the slash there.

### `createFileCacheOptions`, `converterErrorToBuffer`, `createConverterErrorToGzip`

If you pass `cacheErrors: true` to `createFileCacheOptions`, the cache keeps an error that your function throws, except an `AbortError`. Later calls of `getOrCreate` with the same input throw the kept error too. These later calls now throw an `Error` with the same `name`, `message`, `stack`, `cause`, and other properties. In version 5 they threw a text, which began with the name and the message. If your code handles this text, for example by `typeof error === 'string'`, let it read `error.message` and the other properties instead. Do not check the class of the error there, for example by `instanceof HttpError`. Only a `TimeoutError`, a `WorkerError`, and an `AggregateError` keep their class. Any other error, also a `TypeError`, is a plain `Error` in the later calls. Check `error.name` or another property.

If a property of the error holds a bigint, or an object that refers to itself, the cache does not keep the error. It writes a warning, and the next call calls your function again. Version 5 kept such errors too. If your function must not be called again, remove such a property before you throw the error.

If you use one of the two converters without a cache, the bytes that its function `to` gives now hold JSON, and its function `from` gives the error. In version 5, the bytes held the text described above, and `from` gave this text. If you need the text, create it with `formatAny`:

```ts
const text = formatAny(error, {
  pretty: true,
  maxDepth: 10,
  maxItems: 50,
  maxStringLength: 1000,
})
```

### `createPagesElementsChangesTest`

The snapshots hold other data than in version 5. For example, version 5 also saved styles of `::before` and `::after` for elements that have no such pseudo-element. So if version 5 has written your `expectedResultFile`, the test now reports changes on pages that have not changed. Delete this file and run the test once, and it writes a new one. The new file shows the pages as they are at that moment, so do this before you change them.

### `createTestE2e`, `createTestE2eVariants`, `testPage`, `initPage`

A test now fails if a request of its page fails, that is, if the server answers with a status of 400 or above, such as 404, or if no answer comes. A request that the page itself cancels does not count. Version 5 did the same, but it missed many failed requests, so a test that passed with version 5 can fail now. For example, version 5 missed:

- a request to a server that is down
- a request that your test blocks with `route.abort()`
- a request of a frame
- a request of a page that the test has already left
- in WebKit, every failed request

The error of the test lists the failed requests. If one of them is no problem for your test, pass an `errorFilter` that returns `false` for it:

```ts
filters: {
  http: {
    errorFilter: ({ url }) => url.hostname !== 'analytics.example.com',
  },
}
```

If your `errorFilter` already looks at `error`, check it. When the request of the page itself fails, `error` is now only the status, such as `404`. In version 5 it was `404 Not Found`.

### `createTestE2e`, `createTestE2eVariants`

A test that is aborted no longer counts as passed. There are two cases:

- You pass a signal to a test of `createTestE2e`, and the signal aborts before the test has ended. The call of the test now rejects with the reason of the abort. In version 5 it resolved in most cases, as if the test had passed. So a test that hangs until its signal aborts now fails.
- Your test function throws an `AbortError`, for example because something that it waits for was aborted. The test now fails with this error. Version 5 counted the test as passed.

If you abort a test on purpose and wait for its end, catch the reason of the abort:

```ts
await testE2e(args, abortController.signal).catch(error => {
  if (error !== abortController.signal.reason) {
    throw error
  }
})
```

### `createTestE2eVariants`

`createTestE2eVariants` returns the function of `createTestVariants` of `@flemist/test-variants`, as in version 5. But simple-utils now uses version 6 of that library, and version 5 used its version 5. So the migration guide of that library, its file `MIGRATION.md`, also concerns your calls of `createTestE2eVariants`. Check by it the options that you pass, the values that you list for the arguments, and what you do with the result of a run. For example, the error with which a run rejects after a failed test is now another one.

### `createTestE2e`, `createTestE2eVariants`, `testPage`, `initPage`, `subscribeJsErrors`

These functions find more errors in a page, so a test that passed with version 5 can fail now. Version 5 missed the error in these cases:

- The page calls `console.assert` with a false condition.
- An element inside a shadow tree cannot load its file, for example an image. Outside of a shadow tree, version 5 found this error too.
- A script writes a new document by `document.write()`, for example into a frame, and a script in this document throws an error.
- The page was already open when you called `testPage`, `initPage`, or `subscribeJsErrors`, and the error came before the page went to another url.

If such an error is no problem for your test, let `filters.js.filter` return `false` for it. The text of a failed assertion starts with `console.assert: `, and that of an element is, for example, `element error: <img src="/logo.png">`.

If your test calls `page.setContent` or `frame.setContent`, the call now rejects with an error. Playwright removes the listeners for the errors of the page in this call. So with version 5, a test passed although a script in your HTML had thrown an error. Open the HTML by a url instead:

```ts
await page.route('https://example.test/', route =>
  route.fulfill({ contentType: 'text/html', body: html }),
)
await page.goto('https://example.test/')
```

`filters.js.filter`, which is the option `filter` in `subscribeJsErrors`, gets another text for three kinds of errors. If your filter looks for one of the old texts, change it:

- An element cannot load its file, for example an image. The text is now `element error: <img src="/logo.png">`. In version 5 it was `window error: {"isTrusted":true}`.
- Nothing catches an error of a script. The text now starts with the name and the message of the error, for example `window error: TypeError: message`, and then comes the place in the code. In version 5 the place was missing, and in Chromium the text was `window error: Uncaught TypeError: message`.
- The page calls `console.error` or `console.warn`. The text now holds the arguments as Node.js prints them, for example `console.error: text { a: 1 }`. In version 5 there was an empty line between two arguments, and an object was written as JSON.

### `subscribeJsErrors`

`subscribeJsErrors` no longer writes the errors of the page to the console. If you need them there, write them in your `onError`.

If your `filter` or `onError` throws an error, this error is now an uncaught exception, which ends a Node.js process by default. In version 5, `onError` got the error of `filter`, and the error of `onError` was only written to the console. If one of your functions can throw, catch its error inside of it.

### `delay`, `promiseToAbortable`, `waitObservable` in old versions of Node.js

The library no longer supports Node.js 20.0 to 20.14, 21, 22.0, and 22.1. Use Node.js 20.15 or a later 20.x, or Node.js 22.2 or later.

The old versions have a [defect](https://github.com/nodejs/node/issues/43655): when tens of thousands of promises reject before they have a handler, the whole process stands still for seconds. This now happens when you call these three functions so often with a signal that is already aborted. 60,000 such calls stopped the process for 2 to 10 seconds. In version 5 these functions avoided the defect.

### `require` of the package in Node.js

In Node.js 22.12 and later, and in Node.js 20 from 20.19 on, `require('@flemist/simple-utils')` now loads the same ES module that `import` loads, so a program that uses both gets the library only once. In version 5, `require` loaded a separate CommonJS copy of the library.

Because of this, the object that `require` returns is read-only now. If your CommonJS code replaces a function of the library on this object, for example to mock it in a test, the function stays as it was. In a file without `'use strict'`, the assignment does nothing and reports nothing. In a file with it, the assignment throws a `TypeError`. In version 5, the assignment replaced the function.

```js
const utils = require('@flemist/simple-utils')
// Version 5: replaces `delay`. Now: does nothing, or throws in strict mode
utils.delay = () => Promise.resolve()
```

If you need such a replacement, call the library through a function of your own module, and replace that function.

In older versions of Node.js, `require` loads the CommonJS file as before.
