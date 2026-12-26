# Runs inside the container. Reads one JSON request, calls the candidate's function, and
# writes one JSON line per call. It never receives the expected answers.
import asyncio
import inspect
import json
import os
import sys
import time
import types

NOT_JSON = "The function returned a value that can't be shown as JSON"

request = json.loads(sys.stdin.buffer.readline())
entrypoint = request["entrypoint"]

# Keep the real standard output for the protocol, and point the candidate's at standard error.
protocol = os.fdopen(os.dup(1), "w")
os.dup2(2, 1)
os.dup2(os.open(os.devnull, os.O_RDONLY), 0)  # input() fails at once instead of waiting


def send(line):
    protocol.write(json.dumps(line, separators=(",", ":")) + "\n")
    protocol.flush()


def describe(error):
    try:
        return f"{type(error).__name__}: {error}"
    except BaseException:
        return "Unknown error"


send({"type": "ready"})

load_error = None
solution = None
try:
    module = types.ModuleType("solution")
    sys.modules["solution"] = module  # dataclasses look their module up by name
    exec(compile(request["code"], "solution.py", "exec"), module.__dict__)
    solution = getattr(module, entrypoint, None)
    if not callable(solution):
        load_error = f"Function {entrypoint} was not found"
except BaseException as error:  # including SystemExit
    load_error = describe(error)

for call in request["calls"]:
    start = time.perf_counter()
    if load_error:
        line = {"type": "error", "message": load_error}
    else:
        try:
            value = solution(*call["args"])
            if inspect.iscoroutine(value):
                value = asyncio.run(value)
            try:
                json.dumps(value, allow_nan=False)
                line = {"type": "return", "value": value}
            except (TypeError, ValueError, RecursionError):
                line = {"type": "error", "message": NOT_JSON}
        except BaseException as error:
            line = {"type": "error", "message": describe(error)}
    send({**line, "id": call["id"], "durationMs": (time.perf_counter() - start) * 1000})

os._exit(0)  # don't wait for threads the candidate left running
