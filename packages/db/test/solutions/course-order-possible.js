function courseOrderPossible(count, rules) {
  const waitingFor = Array(count).fill(0);
  for (const [course] of rules) waitingFor[course]++;
  const ready = [...waitingFor.keys()].filter((course) => waitingFor[course] === 0);
  for (const done of ready) {
    for (const [course, before] of rules) {
      if (before === done && --waitingFor[course] === 0) ready.push(course);
    }
  }
  return ready.length === count;
}
