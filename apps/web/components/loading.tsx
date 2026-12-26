import { Peek } from "./peek.tsx";

export function Loading({ text }: { text: string }) {
  return (
    <div role="status" className="flex min-h-dvh flex-col items-center justify-center gap-4 text-muted">
      <Peek mood="running" size={56} />
      {text}
    </div>
  );
}
