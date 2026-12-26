"use client";

import { createAuthClient } from "better-auth/react";
import { useState } from "react";

const client = createAuthClient();

export function SignIn() {
  const [error, setError] = useState(false);
  const signIn = async () => {
    const result = await client.signIn.social({ provider: "github", callbackURL: "/" });
    setError(Boolean(result.error));
  };
  return (
    <>
      <button className="button button-main" onClick={signIn}>
        Sign in with GitHub
      </button>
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
