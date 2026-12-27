import { describe, expect, it } from 'vitest'
import { Derived } from './Derived'
import { SubjectWithId } from './SubjectWithId'

describe('SubjectWithId', () => {
  it('calls exclusively the listeners of the id', () => {
    const subject = new SubjectWithId<string, number>()
    const events: string[] = []
    const unsubscribe = subject.subscribe('a', o => {
      events.push(`first a ${o}`)
    })
    subject.subscribe('a', o => {
      events.push(`second a ${o}`)
    })
    subject.subscribe('b', o => {
      events.push(`b ${o}`)
    })
    void subject.emit('a', 1)
    void subject.emit('b', 2)
    void subject.emit('c', 3)
    unsubscribe()
    void subject.emit('a', 4)
    expect(events).toEqual(['first a 1', 'second a 1', 'b 2', 'second a 4'])
  })

  it('emit gives the promise of the listeners of the id', async () => {
    const subject = new SubjectWithId<string>()
    const error = new Error('error')
    subject.subscribe('a', () => Promise.reject(error))
    expect(subject.emit('b')).toBeUndefined()
    await expect(subject.emit('a')).rejects.toBe(error)
  })

  it('getLastEvent gives each new listener the event of its id at once', () => {
    const lastEvents: Record<string, number> = { a: 1, b: 2 }
    const subject = new SubjectWithId<string, number>({
      getLastEvent: id => lastEvents[id],
    })
    const events: string[] = []
    subject.subscribe('a', o => {
      events.push(`first a ${o}`)
    })
    lastEvents.a = 3
    void subject.emit('a', 3)
    subject.subscribe('a', o => {
      events.push(`second a ${o}`)
    })
    subject.subscribe('b', o => {
      events.push(`b ${o}`)
    })
    expect(events).toEqual(['first a 1', 'first a 3', 'second a 3', 'b 2'])
  })

  it('a subscription that throws leaves no listener', () => {
    const error = new Error('error')
    function throwError(): never {
      throw error
    }
    function testError(getLastEvent: () => number, listener: () => void) {
      const subject = new SubjectWithId<string, number>({ getLastEvent })
      expect(() => subject.subscribe('a', listener)).toThrow(error)
      const ids: string[] = []
      subject.forEach((_, id) => {
        ids.push(id)
      })
      expect(ids).toEqual([])
    }
    testError(() => 1, throwError)
    testError(throwError, () => {})
  })

  it('a second call of unsubscribe changes nothing for a listener that has come after the first one', () => {
    const subject = new SubjectWithId<string, number>()
    const events: number[] = []
    const unsubscribe = subject.subscribe('a', () => {})
    unsubscribe()
    subject.subscribe('a', o => {
      events.push(o)
    })
    unsubscribe()
    void subject.emit('a', 1)
    expect(events).toEqual([1])
  })

  it('forEach gives the emitter and the id for each id that has a listener', () => {
    const subject = new SubjectWithId<string, number>()
    const events: string[] = []
    const [, unsubscribeB] = ['a', 'b', 'c'].map(id =>
      subject.subscribe(id, o => {
        events.push(`${id} ${o}`)
      }),
    )
    unsubscribeB()
    subject.forEach((...args) => {
      expect(args).toHaveLength(2)
      const [emitter, id] = args
      void emitter.emit(id.charCodeAt(0))
    })
    expect(events).toEqual(['a 97', 'c 99'])
  })

  it('observable, emitter, and subject of an id', () => {
    const subject = new SubjectWithId<string, number>()
    const events: string[] = []
    const subjectOfId = subject.subject('a')
    const unsubscribes = [
      subject.observable('a').subscribe(o => {
        events.push(`observable ${o}`)
      }),
      subjectOfId.subscribe(o => {
        events.push(`subject ${o}`)
      }),
    ]
    void subject.emitter('a').emit(1)
    void subjectOfId.emit(2)
    void subject.emit('b', 3)
    unsubscribes.forEach(unsubscribe => {
      unsubscribe()
    })
    void subjectOfId.emit(4)
    expect(events).toEqual([
      ...['observable 1', 'subject 1'],
      ...['observable 2', 'subject 2'],
    ])
  })

  it('a Derived of an id and of an observable that depends on this id computes nothing from an old and a new value', () => {
    const subject = new SubjectWithId<string, number>({ getLastEvent: () => 1 })
    for (const source of [subject.observable('a'), subject.subject('a')]) {
      const doubled = new Derived([source], (values: number[]) => values[0] * 2)
      const both = new Derived([source, doubled], (values: number[]) =>
        values.join(' '),
      )
      const events: string[] = []
      const unsubscribe = both.subscribe(value => {
        events.push(value)
      })
      void subject.emit('a', 5)
      unsubscribe()
      expect(events).toEqual(['1 2', '5 10'])
    }
  })
})
