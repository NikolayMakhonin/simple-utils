import type { PromiseOrValue, Unsubscribe } from 'src/common/types/common'
import { Subject } from './Subject'
import type {
  IEmitter,
  Invalidate,
  IObservable,
  ISubject,
  ISubjectWithId,
  Listener,
} from './types'

export type SubjectWithIdOptions<Id, T> = {
  /** Gives the last event of an id. Each new listener of this id gets it at once */
  getLastEvent?: null | ((id: Id) => T)
}

/** Like Subject, but with listeners and events of its own for each id */
export class SubjectWithId<Id, T = void> implements ISubjectWithId<Id, T> {
  // A subject for each id that has a listener
  readonly #subjects = new Map<Id, Subject<T>>()
  readonly #getLastEvent: null | undefined | ((id: Id) => T)

  constructor({ getLastEvent }: SubjectWithIdOptions<Id, T> = {}) {
    this.#getLastEvent = getLastEvent
  }

  subscribe(
    id: Id,
    listener: Listener<T>,
    invalidate?: null | Invalidate,
  ): Unsubscribe {
    let subject = this.#subjects.get(id)
    if (!subject) {
      subject = new Subject<T>({
        // Subject calls the inner function after its last listener has left
        startStopNotifier: () => () => {
          this.#subjects.delete(id)
        },
      })
      this.#subjects.set(id, subject)
    }
    const unsubscribe = subject.subscribe(listener, invalidate)
    if (this.#getLastEvent) {
      try {
        void listener(this.#getLastEvent(id))
      } catch (error) {
        // The caller gets no function to unsubscribe the listener
        unsubscribe()
        throw error
      }
    }
    return unsubscribe
  }

  emit(id: Id, event: T): PromiseOrValue<void> {
    return this.#subjects.get(id)?.emit(event)
  }

  forEach(callback: (emitter: IEmitter<T>, id: Id) => void): void {
    for (const [id, subject] of this.#subjects) {
      callback(subject, id)
    }
  }

  observable(id: Id): IObservable<T> {
    return {
      subscribe: (listener, invalidate) =>
        this.subscribe(id, listener, invalidate),
    }
  }

  emitter(id: Id): IEmitter<T> {
    return {
      emit: event => this.emit(id, event),
    }
  }

  subject(id: Id): ISubject<T> {
    return { ...this.observable(id), ...this.emitter(id) }
  }
}
