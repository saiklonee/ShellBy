"use client";

import { useState } from "react";

export function InviteLink({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/join/${token}`;
  return (
    <div className="mt-3">
      <label className="block font-medium">
        Candidate link
        <input className="field mt-1 font-mono text-sm" readOnly value={link} onFocus={(e) => e.target.select()} />
      </label>
      <p className="mt-2 text-sm text-muted">Copy it now. For safety, Shellby can&apos;t show this link again.</p>
      <button
        type="button"
        className="button mt-3"
        onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}
      >
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}
