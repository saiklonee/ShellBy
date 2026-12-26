function validBrackets(text) {
  const closes = { ")": "(", "]": "[", "}": "{" };
  const open = [];
  for (const char of text) {
    if (!(char in closes)) open.push(char);
    else if (open.pop() !== closes[char]) return false;
  }
  return open.length === 0;
}
