import { useCallback, useEffect, useState } from "react";
import type { User } from "./api.ts";
import { ApiError, api, messageOf, SIGNED_OUT } from "./api.ts";
import { DashboardPage } from "./pages/dashboard.tsx";
import { SignInPage } from "./pages/sign-in.tsx";
import { StatsPage } from "./pages/stats.tsx";
import { navigate, PageLink, usePath } from "./router.tsx";

export function App() {
  const path = usePath();
  // Undefined until the server has said whether there is a session.
  const [user, setUser] = useState<User | null | undefined>();
  const [error, setError] = useState<string | null>(null);

  const findUser = useCallback(async () => {
    setError(null);
    try {
      setUser(await api.me());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setUser(null);
      else setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    findUser();
    const signedOut = () => setUser(null);
    window.addEventListener(SIGNED_OUT, signedOut);
    return () => window.removeEventListener(SIGNED_OUT, signedOut);
  }, [findUser]);

  const onSignInPage = path === "/login" || path === "/signup";
  useEffect(() => {
    if (user && onSignInPage) navigate("/", { replace: true });
  }, [user, onSignInPage]);

  async function logOut() {
    try {
      await api.logOut();
    } catch (err) {
      // A session that is already gone is as good as logged out.
      if (!(err instanceof ApiError && err.status === 401)) {
        return setError(messageOf(err));
      }
    }
    setUser(null);
    navigate("/login");
  }

  const statsId = path.match(/^\/links\/(\d+)$/)?.[1];
  return (
    <>
      <header className="top">
        <PageLink to="/" className="host">
          {window.location.host}
        </PageLink>
        {user && (
          <div className="account">
            <span>{user.email}</span>
            <button type="button" onClick={logOut}>
              Log out
            </button>
          </div>
        )}
      </header>

      {error && (
        <div className="error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={findUser}>
            Try again
          </button>
        </div>
      )}
      {user === undefined && !error && <p>Loading…</p>}
      {user === null && (
        <SignInPage
          key={path}
          isNew={path === "/signup"}
          onSignedIn={setUser}
        />
      )}
      {user &&
        !onSignInPage &&
        (statsId ? (
          <StatsPage key={statsId} id={Number(statsId)} />
        ) : (
          <DashboardPage />
        ))}
    </>
  );
}
