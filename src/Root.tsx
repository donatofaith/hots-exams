import { useEffect, useState } from "react";
import App from "./App";
import AuthScreen from "./AuthScreen";
import { authClient } from "./auth-client";
import { adminRequest } from "./api";

const AUTH_FLOW_KEY = "hots.auth-flow";

function isAccountSetupInProgress() {
  try {
    const flow = window.sessionStorage.getItem(AUTH_FLOW_KEY);
    return flow === "verify" || flow === "success";
  } catch {
    return false;
  }
}

export default function Root() {
  const session = authClient.useSession();
  const [authorised, setAuthorised] = useState(false);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState("");
  const user = session.data?.user;
  const emailVerified = user?.emailVerified === true;

  useEffect(() => {
    let active = true;
    if (session.isPending) return;
    if (isAccountSetupInProgress() || !user || !emailVerified) {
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
  }, [session.isPending, user?.id, emailVerified]);

  if (session.isPending) return <main className="auth-shell"><section className="auth-card"><p>Checking your secure session…</p></section></main>;

  // Keep signup and the post-verification confirmation visible even if Neon
  // briefly creates a verified session. The user must explicitly continue to
  // login before the protected administrator app can mount.
  if (isAccountSetupInProgress()) return <AuthScreen />;
  if (!user || !emailVerified) return <AuthScreen />;
  if (checking) return <main className="auth-shell"><section className="auth-card"><p>Checking your secure session…</p></section></main>;
  if (!authorised) return <main className="auth-shell"><section className="auth-card"><h1>Access not available</h1><p>{failure || "This account is not authorised to access the administrator workspace."}</p><button className="auth-submit" onClick={() => authClient.signOut()}>Sign out</button></section></main>;
  return <App />;
}
