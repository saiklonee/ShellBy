"use client";

import { createAuthClient } from "better-auth/react";
import { useState } from "react";

const client = createAuthClient();

export function SignIn({ options }: { options: { id: string; name: string }[] }) {
  const [error, setError] = useState(false);
  const signIn = async (provider: string) => {
    const result = await client.signIn.social({ provider, callbackURL: "/" });
    setError(Boolean(result.error));
  };
  if (options.length === 0) return <p>Sign-in isn&apos;t set up yet. Add GitHub or Google keys to the .env file.</p>;
  return (
    <>
      <div className="flex flex-wrap gap-3">
        {options.map(({ id, name }) => (
          <button key={id} className="button button-main" onClick={() => signIn(id)}>
            Sign in with {name}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-fail">
          Sign-in didn&apos;t start. Please try again.
        </p>
      )}
    </>
  );
}

export function SignOut() {
  return (
    <button className="button" onClick={() => client.signOut().then(() => window.location.assign("/"))}>
      Sign out
    </button>
  );
}
