import { useEffect, useState } from "react";
import App from "./App";
import AuthScreen from "./AuthScreen";
import { authClient } from "./auth-client";
import { adminRequest } from "./api";

export default function Root() {
  const session = authClient.useSession();
  const [authorised, setAuthorised] = useState(false);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    let active = true;
    if (session.isPending) return;
    if (!session.data?.user) {
      setAuthorised(false);
      setChecking(false);
      setFailure("");
      return;
    }
    setChecking(true);
    adminRequest("/api/admin/session")
      .then(() => { if (active) { setAuthorised(true); setFailure(""); } })
      .catch((error: unknown) => {
        if (active) {
          setAuthorised(false);
          setFailure(error instanceof Error ? error.message : "Administrator access could not be verified.");
        }
      })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [session.isPending, session.data?.user?.id]);

  if (session.isPending || checking) return <main className="auth-shell"><section className="auth-card"><p>Checking your secure session…</p></section></main>;
  if (!session.data?.user) return <AuthScreen />;
  if (!authorised) return <main className="auth-shell"><section className="auth-card"><h1>Access not available</h1><p>{failure || "This account is not authorised to access the administrator workspace."}</p><button className="auth-submit" onClick={() => authClient.signOut()}>Sign out</button></section></main>;
  return <App />;
}
