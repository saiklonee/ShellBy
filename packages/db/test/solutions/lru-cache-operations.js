function lruCacheOperations(capacity, operations) {
  const cache = new Map(); // a Map remembers insertion order, so the first key is the oldest
  return operations.map(([name, key, value]) => {
    if (name === "get") {
      if (!cache.has(key)) return -1;
      value = cache.get(key);
    }
    cache.delete(key);
    cache.set(key, value);
    if (cache.size > capacity) cache.delete(cache.keys().next().value);
    return name === "get" ? value : null;
  });
}
