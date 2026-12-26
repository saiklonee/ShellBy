import { Logo } from "./logo.tsx";
import { Peek } from "./peek.tsx";

/** A whole page with one message, for example when something can't be opened. */
export function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col px-6 py-6">
      <Logo />
      <main className="m-auto w-full max-w-md py-12">
        <Peek mood="stopped" size={56} />
        <h1 className="mt-6 mb-3 text-2xl">{title}</h1>
        {children}
      </main>
    </div>
  );
}
