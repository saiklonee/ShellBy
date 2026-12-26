import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";
import type { Json, Language } from "@shellby/core/types";
import { describe, expect, test } from "vitest";

const NOT_JSON = "The function returned a value that can't be shown as JSON";

type Line = { type: string; id?: string; value?: Json; message?: string; durationMs?: number };

/** Calls `f` once per argument list, in one container, over the real protocol. */
async function run(language: Language, code: string, argLists: Json[][] = [[]], entrypoint = "f") {
  const child = spawn("docker", ["run", "-i", "--rm", "--network=none", `shellby-${language}:dev`]);
  const calls = argLists.map((args, i) => ({ id: `t${i + 1}`, args }));
  child.stdin.write(JSON.stringify({ code, entrypoint, calls }) + "\n"); // left open, as the worker does
  const [stdout, stderr] = await Promise.all([text(child.stdout), text(child.stderr)]);
  expect(stdout, stderr).not.toBe("");
  const lines = stdout.trimEnd().split("\n").map((line) => JSON.parse(line) as Line);
  expect(stdout.split("\n")[0]).toBe('{"type":"ready"}'); // the worker matches these exact bytes
  return { results: lines.slice(1), stderr };
}

const samples = {
  javascript: {
    printLots: `function f() { for (let i = 0; i < 1000; i++) console.log("x".repeat(999)); return 1; }`,
    add: "function f(a, b) { return a + b; }",
    print: `function f() { console.log("hello"); process.stdout.write("raw"); return 1; }`,
    throwOnce: `function f(x) { if (x === 0) throw new TypeError("no zero"); return x; }`,
    syntaxError: "function f( {",
    async: "const f = async (x) => { await null; return x * 2; }",
    mutate: "function f(list) { list.push(1); return list; }",
    leftover: "function f() { setInterval(() => {}, 1000); return 1; }",
  },
  python: {
    printLots: `def f():\n    for i in range(1000): print("x" * 999)\n    return 1`,
    add: "def f(a, b):\n    return a + b",
    print: `import os\ndef f():\n    print("hello")\n    os.write(1, b"raw")\n    return 1`,
    throwOnce: `def f(x):\n    if x == 0:\n        raise TypeError("no zero")\n    return x`,
    syntaxError: "def f(:",
    async: "async def f(x):\n    return x * 2",
    mutate: "def f(items):\n    items.append(1)\n    return items",
    leftover: "import threading, time\ndef f():\n    threading.Thread(target=time.sleep, args=(60,)).start()\n    return 1",
  },
};

describe.concurrent.each(["javascript", "python"] as const)("%s harness", (language) => {
  const code = samples[language];

  test("returns the answer with its duration", async () => {
    const { results } = await run(language, code.add, [[1, 2], ["a", "é"]]);
    expect(results).toEqual([
      { type: "return", id: "t1", value: 3, durationMs: expect.any(Number) },
      { type: "return", id: "t2", value: "aé", durationMs: expect.any(Number) },
    ]);
  });

  test("sends printed text to standard error only", async () => {
    const { results, stderr } = await run(language, code.print);
    expect(results).toMatchObject([{ type: "return", value: 1 }]);
    expect(stderr).toContain("hello");
    expect(stderr).toContain("raw");
  });

  test("loses no printed text", async () => {
    const { stderr } = await run(language, code.printLots);
    expect(stderr.length).toBe(1_000_000);
  });

  test("keeps going after one call throws", async () => {
    const { results } = await run(language, code.throwOnce, [[0], [5]]);
    expect(results).toMatchObject([
      { type: "error", id: "t1", message: "TypeError: no zero" },
      { type: "return", id: "t2", value: 5 },
    ]);
  });

  test("reports a syntax error for every call", async () => {
    const { results } = await run(language, code.syntaxError, [[1], [2]]);
    expect(results).toHaveLength(2);
    for (const result of results) {
      expect(result).toMatchObject({ type: "error", message: expect.stringContaining("SyntaxError") });
    }
  });

  test("reports a missing function", async () => {
    const { results } = await run(language, code.add, [[1, 2]], "missing");
    expect(results).toMatchObject([{ type: "error", message: "Function missing was not found" }]);
  });

  test("waits for async functions", async () => {
    const { results } = await run(language, code.async, [[4]]);
    expect(results).toMatchObject([{ type: "return", value: 8 }]);
  });

  test("gives each call fresh arguments", async () => {
    const { results } = await run(language, code.mutate, [[[]], [[]]]);
    expect(results.map((r) => r.value)).toEqual([[1], [1]]);
  });

  test("finishes even when the code leaves work running", async () => {
    const { results } = await run(language, code.leftover);
    expect(results).toMatchObject([{ type: "return", value: 1 }]);
  });
});

describe.concurrent("values that are not JSON", () => {
  test("javascript", async () => {
    const { results } = await run(
      "javascript",
      `function f(kind) {
        const circular = {}; circular.self = circular;
        const shared = [1];
        return { undefined: undefined, function: () => 1, nan: NaN, circular, map: new Map(),
          nested: [undefined], shared: [shared, shared], null: null }[kind];
      }`,
      [["undefined"], ["function"], ["nan"], ["circular"], ["map"], ["nested"], ["shared"], ["null"]],
    );
    expect(results.map((r) => r.message ?? r.value)).toEqual([
      NOT_JSON, NOT_JSON, NOT_JSON, NOT_JSON, NOT_JSON, NOT_JSON, [[1], [1]], null,
    ]);
  });

  test("python", async () => {
    const { results } = await run(
      "python",
      `def f(kind):
    circular = []
    circular.append(circular)
    return {"set": {1}, "nan": float("nan"), "circular": circular, "none": None, "tuple": (1, 2)}[kind]`,
      [["set"], ["nan"], ["circular"], ["none"], ["tuple"]],
    );
    expect(results.map((r) => r.message ?? r.value)).toEqual([NOT_JSON, NOT_JSON, NOT_JSON, null, [1, 2]]);
  });
});
