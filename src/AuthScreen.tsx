import { useEffect, useState, type FormEvent } from "react";
import { authClient } from "./auth-client";
import { schools, type School } from "./schools";

type Step = "signUp" | "signIn" | "verify" | "forgot" | "reset";
const KEY = "hots.pending-email";
const remember = (email: string) => { try { email ? sessionStorage.setItem(KEY, email) : sessionStorage.removeItem(KEY); } catch { /* Works without storage. */ } };
const remembered = () => { try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; } };

const SCHOOL = "hots.school";
/** The school picked at sign-up, kept until the first login saves it to the account. */
export const pickedSchool = (email: string): School | null => { try { const v = JSON.parse(localStorage.getItem(SCHOOL) ?? "null"); return v?.email === email.toLowerCase() ? v.school : null; } catch { return null; } };
export const forgetSchool = () => { try { localStorage.removeItem(SCHOOL); } catch { /* Nothing to clear. */ } };
export function SchoolPicker({ value, onPick }: { value: School | ""; onPick: (s: School) => void }) {
  return <fieldset className="schools"><legend>Your school</legend><div>{schools.map((s) => <button type="button" key={s.id} aria-pressed={value === s.id} onClick={() => onPick(s.id)}>{s.name}</button>)}</div></fieldset>;
}

type Failure = { code?: string; message?: string; status?: number };
const matches = (cause: unknown, pattern: RegExp) => {
  const e = (cause ?? {}) as Failure;
  return pattern.test((e.code ?? "") + " " + (e.message ?? ""));
};
function explain(cause: unknown) {
  if (matches(cause, /invalid.?email.?or.?password|invalid.?credential|user.?not.?found/i)) return "That email and password don’t match. Check them and try again.";
  if (matches(cause, /expired/i)) return "That code has expired. Ask for a new one.";
  if (matches(cause, /invalid.?otp|too.?many.?attempts/i)) return "That code isn’t right. Use the newest email, or ask for a new code.";
  if (matches(cause, /failed to fetch|network|load failed/i)) return "No network. Check your connection and try again.";
  if (matches(cause, /rate|too many/i)) return "Too many tries. Wait a minute, then try again.";
  return (cause as Failure)?.message || "That didn’t work. Try again.";
}
async function run<T extends { error?: unknown }>(work: Promise<T>) {
  const result = await work;
  if (result.error) throw result.error;
  return result;
}

export default function AuthScreen({ pendingEmail, onReady }: { pendingEmail: string; onReady: () => void }) {
  const waiting = pendingEmail || remembered();
  const [step, setStep] = useState<Step>(waiting ? "verify" : "signUp");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(waiting);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [code, setCode] = useState(""), [school, setSchool] = useState<School | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => { if (pendingEmail) { setEmail(pendingEmail); setStep("verify"); } }, [pendingEmail]);
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const address = email.trim().toLowerCase();
  const go = (next: Step, message = "") => { setStep(next); setCode(""); setError(""); setNotice(message); };
  const attempt = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (cause) { setError(explain(cause)); } finally { setBusy(false); }
  };
  const sendCode = (type: "email-verification" | "forget-password") => run(authClient.emailOtp.sendVerificationOtp({ email: address, type }));
  const toVerify = (message: string) => { remember(address); setWait(60); go("verify", message); };
  const enter = () => { remember(""); onReady(); };

  const logIn = async () => {
    try { await run(authClient.signIn.email({ email: address, password })); }
    catch (cause) {
      if (!matches(cause, /not.?verified/i)) throw cause;
      await sendCode("email-verification");
      return toVerify("Confirm your email first. We’ve sent you a new code.");
    }
    enter();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (step === "signUp" && !school) { setNotice(""); return setError("Pick your school: Certificate, Diploma or Bachelor."); }
    void attempt(async () => {
      if (step === "signUp") {
        try { await run(authClient.signUp.email({ email: address, password, name: name.trim().replace(/\s+/g, " ") })); }
        catch (cause) {
          if (!matches(cause, /already|exists/i)) throw cause;
          return go("signIn", "You already have an account with this email. Log in instead.");
        }
        try { localStorage.setItem(SCHOOL, JSON.stringify({ email: address, school })); } catch { /* They are asked again after login. */ }
        toVerify("");
      } else if (step === "signIn") await logIn();
      else if (step === "verify") {
        await run(authClient.emailOtp.verifyEmail({ email: address, otp: code }));
        const session = await authClient.getSession();
        if (session.data?.user?.emailVerified) return enter();
        remember("");
        if (password) return logIn();
        go("signIn", "Your email is confirmed. Log in to continue.");
      } else if (step === "forgot") {
        await sendCode("forget-password");
        setPassword(""); setWait(60); go("reset");
      } else {
        await run(authClient.emailOtp.resetPassword({ email: address, otp: code, password }));
        await logIn();
      }
    });
  };
  const resend = () => attempt(async () => {
    await sendCode(step === "reset" ? "forget-password" : "email-verification");
    setWait(60); setNotice("We’ve sent a new code. Use the newest email.");
  });
  const restart = async () => { remember(""); if (pendingEmail) { await authClient.signOut().catch(() => undefined); return onReady(); } go("signUp"); };

  const text = {
    signUp: ["Create your account", "You only do this once. Use your name as it should appear on your result.", "Create account"],
    signIn: ["Welcome back", "Log in to see your exam.", "Log in"],
    verify: ["Check your email", "", "Confirm email"],
    forgot: ["Reset your password", "We’ll send a code to your email.", "Send code"],
    reset: ["Choose a new password", "", "Save and log in"],
  }[step];
  const withCode = step === "verify" || step === "reset";

  return (
    <main className="auth">
      <header className="auth-top">
        <img src="/hots-logo.jpg" alt="" />
        <div><b>HOTS Exam Desk</b><span>Heaven-Oriented Theological Seminary</span></div>
      </header>
      <section className="auth-sheet"><div className="auth-inner">
        <h1>{text[0]}</h1>
        <p>{withCode ? <>Enter the 6-digit code we sent to <b className="break">{email}</b>. Check your spam folder too.</> : text[1]}</p>
        <form onSubmit={submit}>
          {step === "signUp" && <label className="field">Full name
            <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Grace Adeyemi" required minLength={2} maxLength={100} /></label>}
          {step === "signUp" && <SchoolPicker value={school} onPick={(s) => { setSchool(s); setError(""); }} />}
          {!withCode && <label className="field">Email
            <input type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" required maxLength={254} /></label>}
          {withCode && <label className="field">Code
            <input className="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" required pattern="\d{6}" title="The 6 digits from your email" /></label>}
          {(step === "signUp" || step === "signIn" || step === "reset") && <div className="field">
            <label htmlFor="password">{step === "reset" ? "New password" : "Password"}</label>
            <div className="password">
              <input id="password" type={show ? "text" : "password"} autoComplete={step === "signIn" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={step === "signIn" ? "Your password" : "At least 8 characters"} required minLength={8} maxLength={128} />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button>
            </div></div>}
          {error && <div className="alert bad" role="alert">{error}</div>}
          {notice && <div className="alert" role="status">{notice}</div>}
          <button className="btn navy big" disabled={busy}>{busy ? "Please wait…" : text[2]}</button>
        </form>
        <div className="auth-links">
          {withCode && <button className="link" disabled={busy || wait > 0} onClick={resend}>{wait > 0 ? "Send a new code in " + wait + "s" : "Send a new code"}</button>}
          {step === "verify" && <button className="link" onClick={restart}>Use a different email</button>}
          {step === "signUp" && <button className="link" onClick={() => go("signIn")}>I already have an account</button>}
          {step === "signIn" && <><button className="link" onClick={() => go("forgot")}>I forgot my password</button><button className="link" onClick={() => go("signUp")}>I need to create an account</button></>}
          {(step === "forgot" || step === "reset") && <button className="link" onClick={() => go("signIn")}>Back to log in</button>}
        </div>
      </div></section>
    </main>
  );
}
