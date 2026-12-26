import Link from "next/link";
import { Peek } from "./peek.tsx";

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight">
      <Peek mood="idle" size={28} />
      Shellby
    </Link>
  );
}
