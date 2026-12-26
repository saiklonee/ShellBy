// Runs inside the container. Reads one JSON request, calls the candidate's function, and
// writes one JSON line per call. It never receives the expected answers.
import { readSync, writeSync } from "node:fs";
import { createRequire } from "node:module";
import { Writable } from "node:stream";

const NOT_JSON = "The function returned a value that can't be shown as JSON";

const send = (line) => writeSync(1, JSON.stringify(line) + "\n");

const { code, entrypoint, calls } = JSON.parse(readLine());

// Standard output is for the protocol, so everything the candidate prints goes to standard error.
// Writes are synchronous. Node's own are not, so a busy loop or an exit would lose text.
const printed = new Writable({
  write(chunk, _encoding, done) {
    writeSync(2, chunk);
    done();
  },
});
Object.defineProperty(process, "stdout", { get: () => printed });
Object.defineProperty(process, "stderr", { get: () => printed });
send({ type: "ready" });

let solution;
let loadError;
try {
  solution = new Function("require", `${code}\n;return typeof ${entrypoint} === "function" ? ${entrypoint} : undefined;`)(
    createRequire("/tmp/"),
  );
  if (!solution) loadError = `Function ${entrypoint} was not found`;
} catch (error) {
  loadError = describe(error);
}

for (const { id, args } of calls) {
  const start = performance.now();
  let line;
  try {
    if (loadError) throw loadError;
    const value = await solution(...args);
    line = isJson(value, []) ? { type: "return", id, value } : { type: "error", id, message: NOT_JSON };
  } catch (error) {
    line = { type: "error", id, message: describe(error) };
  }
  send({ ...line, durationMs: performance.now() - start });
}
process.exit(0); // don't wait for timers the candidate left running

/** The request is one line. Waiting for end of input instead would need the sender to disconnect. */
function readLine() {
  const chunks = [];
  const buffer = Buffer.alloc(65_536);
  let size;
  do {
    size = readSync(0, buffer);
    chunks.push(Buffer.from(buffer.subarray(0, size)));
  } while (size > 0 && buffer[size - 1] !== 10);
  return Buffer.concat(chunks).toString();
}

function describe(error) {
  try {
    return String(error);
  } catch {
    return "Unknown error";
  }
}

// JSON.stringify would quietly turn NaN into null and a Map into {}, so check instead.
function isJson(value, parents) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || parents.includes(value)) return false;
  const inside = [...parents, value];
  if (Array.isArray(value)) return Array.from(value).every((item) => isJson(item, inside));
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.values(value).every((item) => isJson(item, inside));
}
