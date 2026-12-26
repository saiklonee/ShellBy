from collections import deque
from string import ascii_lowercase


def word_ladder_length(start, end, words):
    allowed = set(words)
    queue = deque([(start, 1)])
    while queue:
        word, length = queue.popleft()
        if word == end:
            return length
        for i in range(len(word)):
            for letter in ascii_lowercase:
                other = word[:i] + letter + word[i + 1 :]
                if other in allowed:
                    allowed.remove(other)
                    queue.append((other, length + 1))
    return 0
