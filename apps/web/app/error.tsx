"use client";

import { Notice } from "../components/notice.tsx";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Notice title="Shellby had a problem">
      <p className="mb-6 text-muted">Saved work is safe. Try again, and if it keeps happening, wait a few minutes.</p>
      <button className="button button-main" onClick={reset}>
        Try again
      </button>
    </Notice>
  );
}
