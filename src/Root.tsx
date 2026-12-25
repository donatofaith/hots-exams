import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import AuthScreen, { forgetSchool, pickedSchool, SchoolPicker } from "./AuthScreen";
import type { School } from "./schools";
import StudentApp from "./student/StudentApp";
import { authClient } from "./auth-client";
import { messageOf, request, RequestError } from "./api";

const AdminApp = lazy(() => import("./admin/AdminApp"));
type Me = { role: "admin" | "student"; name: string; school: School | null };

export async function logOut() {
  await authClient.signOut().catch(() => undefined);
  window.location.reload();
}

export function Notice({ title, text, action, label }: { title: string; text?: string; action?: () => void; label?: string }) {
  return <main className="night"><div className="night-body"><section className="arch">
    <img className="crest" src="/hots-logo.jpg" alt="Heaven-Oriented Theological Seminary crest" />
    <h1>{title}</h1>{text && <p>{text}</p>}
    {action && <button className="btn gold big" onClick={action}>{label}</button>}
  </section></div></main>;
}

const saveSchool = async (school: School) => (await request<{ data: { school: School } }>("/api/student", { action: "school", school })).data.school;

function ChooseSchool({ name, onDone }: { name: string; onDone: (s: School) => void }) {
  const [school, setSchool] = useState<School | "">(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  return <main className="night"><div className="night-body"><section className="arch">
    <img className="crest" src="/hots-logo.jpg" alt="Heaven-Oriented Theological Seminary crest" />
    <h1>{name}</h1><p>Pick your school so you get the right exams. You can’t change it yourself later.</p>
    <SchoolPicker value={school} onPick={setSchool} />
    {error && <div className="alert bad" role="alert">{error}</div>}
    <button className="btn gold big" disabled={!school || busy} onClick={async () => { if (!school) return; setBusy(true); setError(""); try { onDone(await saveSchool(school)); } catch (cause) { setError(messageOf(cause)); setBusy(false); } }}>{busy ? "Saving…" : "Continue"}</button>
    <button className="link" onClick={logOut}>Log out</button>
  </section></div></main>;
}

export default function Root() {
  const session = authClient.useSession();
  const user = session.data?.user;
  const email = user?.email ?? "";
  const signedIn = Boolean(user && user.emailVerified);
  const [me, setMe] = useState<Me | null>(null);
  const [failure, setFailure] = useState<{ message: string; retry: boolean } | null>(null);

  const load = useCallback(() => {
    setFailure(null);
    request<{ data: Me }>("/api/student?view=me").then(async ({ data }) => {
      const picked = email ? pickedSchool(email) : null;
      if (data.role === "student" && !data.school && picked) data.school = await saveSchool(picked);
      if (data.school) forgetSchool();
      setMe(data);
    }).catch((error) => {
      const status = error instanceof RequestError ? error.status : 500;
      setFailure({ message: messageOf(error), retry: status === 0 || status >= 500 });
    });
  }, [email]);
  // The login library reports "no user" for a moment whenever it checks again or the network drops.
  // Once someone is in, or is filling in a form, the screen must not change because of that.
  const settled = useRef(false);
  if (!session.isPending) settled.current = true;
  useEffect(() => { if (signedIn) load(); }, [signedIn, user?.id, load]);

  if (me) return me.role === "admin"
    ? <Suspense fallback={<Notice title="Loading…" />}><AdminApp name={me.name} /></Suspense>
    : me.school ? <StudentApp /> : <ChooseSchool name={me.name} onDone={(school) => setMe({ ...me, school })} />;
  if (!settled.current && !user) return <Notice title="Loading…" />;
  if (!signedIn) return <AuthScreen pendingEmail={user && !user.emailVerified ? user.email : ""} onReady={() => window.location.reload()} />;
  if (failure) return failure.retry
    ? <Notice title="We couldn’t connect" text={failure.message} action={load} label="Try again" />
    : <Notice title="You can’t enter" text={failure.message} action={logOut} label="Log out" />;
  return <Notice title="Loading…" />;
}
