from collections import OrderedDict


def lru_cache_operations(capacity, operations):
    cache = OrderedDict()
    outputs = []
    for name, key, *rest in operations:
        if name == "put":
            cache[key] = rest[0]
            cache.move_to_end(key)
            if len(cache) > capacity:
                cache.popitem(last=False)
            outputs.append(None)
        elif key in cache:
            cache.move_to_end(key)
            outputs.append(cache[key])
        else:
            outputs.append(-1)
    return outputs
