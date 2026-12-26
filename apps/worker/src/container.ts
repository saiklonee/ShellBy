import type { Json, Language } from "@shellby/core/types";

export type ContainerInput = {
  language: Language;
  code: string;
  entrypoint: string;
  calls: { id: string; args: Json[] }[];
  timeoutMs: number;
};
export type ContainerOutcome = {
  end: "completed" | "timed_out" | "memory_limit" | "output_limit" | "crashed";
  returns: { id: string; value?: Json; error?: string; durationMs: number }[];
  output: string;
  elapsedMs: number;
};
export type RunContainer = (input: ContainerInput) => Promise<ContainerOutcome>;
