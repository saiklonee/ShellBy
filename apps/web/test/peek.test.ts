import type { RunStatus } from "@shellby/core/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { moodOf, Peek } from "../components/peek.tsx";

const draw = (props: Parameters<typeof Peek>[0]) => renderToStaticMarkup(createElement(Peek, props));

test("idle has two round eyes in an opening", () => {
  const svg = draw({ mood: "idle", size: 40 });
  expect(svg).toContain('<rect x="-35" y="6" width="70" height="26" rx="13" fill="#F5F3EE"');
  expect(svg).toContain('<circle cx="-13" cy="19" r="6" fill="#4B3FD1"');
  expect(svg).toContain('<circle cx="13" cy="19" r="6" fill="#4B3FD1"');
  expect(svg).not.toContain("peek-look");
});

test("running moves the same eyes", () => {
  const svg = draw({ mood: "running", size: 40 });
  expect(svg).toContain("peek-look");
  expect(svg.match(/<circle/g)).toHaveLength(2);
});

test("passed has curved eyes", () => {
  const svg = draw({ mood: "passed", size: 40 });
  expect(svg).toContain("M-20 22Q-13 12-6 22");
  expect(svg).toContain("M6 22Q13 12 20 22");
  expect(svg).toContain('stroke="#4B3FD1" stroke-width="5" stroke-linecap="round"');
  expect(svg).not.toContain("<circle");
});

test("stopped has only a line", () => {
  const svg = draw({ mood: "stopped", size: 40 });
  expect(svg).toContain('d="M-32 19H32" stroke="#F5F3EE" stroke-width="6" stroke-linecap="round"');
  expect(svg).not.toMatch(/<circle|<rect/);
});

test("on dark, the colours swap", () => {
  const svg = draw({ mood: "idle", size: 40, onDark: true });
  expect(svg).toMatch(/<path fill="#F5F3EE"/);
  expect(svg).toContain('rx="13" fill="#191731"');
  expect(svg).toContain('fill="#A79FFF"');
});

test.each<[RunStatus, string]>([
  ["queued", "running"], ["running", "running"], ["passed", "passed"],
  ["timed_out", "stopped"], ["memory_limit", "stopped"], ["output_limit", "stopped"],
  ["failed", "idle"], ["runtime_error", "idle"], ["internal_error", "idle"],
])("%s looks %s", (status, mood) => expect(moodOf(status)).toBe(mood));
