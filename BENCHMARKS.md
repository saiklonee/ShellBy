# Benchmarks

Only numbers printed by scripts in this repo. Each block is unedited script output.

## 1,000 runs at once

`pnpm bench:burst --runs 1000` adds 1,000 runs together: 70% correct, 20% wrong and 10% endless loops,
half JavaScript and half Python. Each normal run uses two new containers, and an endless loop uses one.

```
Date: 2026-12-26
Machine: AMD Ryzen 5 7235HS, 8 threads, 24 GB memory, Windows_NT 10.0.26300
Docker: 29.10.2, 8 CPUs, 12 GB memory, runtime runc
Adding 1000 runs for 7 at a time
Finished: 1000 of 1000
Lost: 0, finished more than once: 0, retried: 0, wrong status: 0
Time to add all runs: 0.3 s
Total time: 641.8 s, 1.56 runs per second
Waiting time: median 323.0 s, 95th percentile 605.8 s
Most containers at once: 7, left behind: 0
```

This is a laptop running Docker Desktop. The waiting time is long because all 1,000 runs arrive together
and only 7 run at a time.

## Worker killed during a run

`pnpm bench:crash` kills a worker process halfway through a run and starts another one.

```
Date: 2026-12-26
Machine: AMD Ryzen 5 7235HS, 8 threads, 24 GB memory, Windows_NT 10.0.26300
Docker: 29.10.2, 8 CPUs, 12 GB memory, runtime runc
Killed the worker during the run. Containers left running: 1
Started another worker. Containers left running: 0
Status: passed, started 2 times
Time from crash to result: 15.5 s
```

## Typing delay while 200 runs wait

`pnpm bench:sync` connects two people to one room and makes 1,000 edits, 25 a second. Meanwhile 200 real
runs from 200 other rooms go through the queue. It measures from the edit on one side until the other
side has it.

```
Date: 2026-12-26
Machine: AMD Ryzen 5 7235HS, 8 threads, 24 GB memory, Windows_NT 10.0.26300
Docker: 29.10.2, 8 CPUs, 12 GB memory, runtime runc
Edits sent: 1000, received: 1000
Runs waiting: 193 at the start, 83 at the end
Delay: median 1.6 ms, 95th percentile 2.6 ms, longest 6.1 ms
```

Everything ran on one laptop, so this is the time Shellby itself adds. It doesn't include internet
delay or drawing the text on screen. The live servers still have to be measured.
