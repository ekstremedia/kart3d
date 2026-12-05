/** A small typed event emitter. A listener that throws never stops the others. */

export type Listener<T> = (payload: T) => void;

export interface Emitter<Events extends Record<string, unknown>> {
  /** Adds a listener. Returns a function that removes it again. */
  on<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void;
  off<K extends keyof Events>(event: K, listener: Listener<Events[K]>): void;
  emit<K extends keyof Events>(event: K, payload: Events[K]): void;
  /** Removes every listener. */
  clear(): void;
  /** How many listeners there are in total: for tests, and to prove nothing leaks. */
  size(): number;
}

export function createEmitter<Events extends Record<string, unknown>>(): Emitter<Events> {
  const listeners = new Map<keyof Events, Set<Listener<never>>>();

  const emitter: Emitter<Events> = {
    on(event, listener) {
      let set = listeners.get(event);
      if (!set) listeners.set(event, (set = new Set()));
      set.add(listener as Listener<never>);
      return () => emitter.off(event, listener);
    },
    off(event, listener) {
      const set = listeners.get(event);
      if (!set) return;
      set.delete(listener as Listener<never>);
      if (set.size === 0) listeners.delete(event);
    },
    emit(event, payload) {
      const set = listeners.get(event);
      if (!set) return;
      // Iterate a copy: a listener may unsubscribe itself or others while being called.
      for (const listener of [...set]) {
        try {
          (listener as Listener<Events[typeof event]>)(payload);
        } catch (error) {
          // A bug in a host listener must not break the viewer or the other listeners.
          console.error('kart3d: a listener threw', error);
        }
      }
    },
    clear() {
      listeners.clear();
    },
    size() {
      let n = 0;
      for (const set of listeners.values()) n += set.size;
      return n;
    },
  };
  return emitter;
}
