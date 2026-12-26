function wordLadderLength(start, end, words) {
  const unused = new Set(words);
  let level = [start];
  for (let length = 1; level.length > 0; length++) {
    if (level.includes(end)) return length;
    const next = [];
    for (const word of level) {
      for (const other of unused) {
        if ([...word].filter((letter, i) => letter !== other[i]).length !== 1) continue;
        unused.delete(other);
        next.push(other);
      }
    }
    level = next;
  }
  return 0;
}
