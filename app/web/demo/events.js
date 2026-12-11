// Ersatz für node:events im Browser (nur was die Adapter brauchen).
export class EventEmitter {
  #handlers = new Map();
  on(name, fn) {
    if (!this.#handlers.has(name)) this.#handlers.set(name, new Set());
    this.#handlers.get(name).add(fn);
    return this;
  }
  off(name, fn) {
    this.#handlers.get(name)?.delete(fn);
    return this;
  }
  once(name, fn) {
    const wrap = (...args) => {
      this.off(name, wrap);
      fn(...args);
    };
    return this.on(name, wrap);
  }
  emit(name, ...args) {
    for (const fn of [...(this.#handlers.get(name) ?? [])]) fn(...args);
    return this.#handlers.has(name);
  }
}
