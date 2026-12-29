import type { FormEvent } from "react";
import { useState } from "react";
import type { User } from "../api.ts";
import { api, messageOf } from "../api.ts";
import { PageTitle } from "../components/page-title.tsx";
import { Tape } from "../components/tape.tsx";
import { PageLink } from "../router.tsx";

type Props = { isNew: boolean; onSignedIn: (user: User) => void };

export function SignInPage({ isNew, onSignedIn }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentials = {
      email: String(fields.get("email")),
      password: String(fields.get("password")),
    };
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await (isNew ? api.signUp : api.logIn)(credentials));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  const action = isNew ? "Create account" : "Log in";
  return (
    <main className="sign-in">
      <section className="demo" aria-label="What this does">
        <p className="demo-long">
          https://example.com/files/2026/reports/annual/final/annual-report-v7.pdf?download=true&amp;ref=newsletter
        </p>
        <p className="demo-short">
          <span>{window.location.host}/</span>
          <Tape code="report" feeding />
        </p>
      </section>

      <form className="sheet" onSubmit={submit}>
        <PageTitle title={action} />
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={isNew ? "new-password" : "current-password"}
            minLength={isNew ? 10 : undefined}
            maxLength={256}
            required
          />
          {isNew && <small>At least 10 characters</small>}
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="key" disabled={busy}>
          {action}
        </button>
        <p>
          {isNew ? "Already have an account?" : "New here?"}{" "}
          <PageLink to={isNew ? "/login" : "/signup"}>
            {isNew ? "Log in" : "Create account"}
          </PageLink>
        </p>
      </form>
    </main>
  );
}
