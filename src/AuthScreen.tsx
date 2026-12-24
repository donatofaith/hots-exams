import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, MailCheck, ShieldCheck, Sparkles } from "lucide-react";
import { authClient } from "./auth-client";

type AuthMode = "signIn" | "signUp";
type AuthStep = "auth" | "verify" | "success";

const FLOW_KEY = "hots.auth-flow";
const PENDING_EMAIL_KEY = "hots.pending-email";
const SUCCESS_EMAIL_KEY = "hots.success-email";

function storageGet(key: string) {
  try { return window.sessionStorage.getItem(key) ?? ""; } catch { return ""; }
}
function storageSet(key: string, value: string) {
  try { window.sessionStorage.setItem(key, value); } catch { /* Keep the current screen usable when storage is unavailable. */ }
}
function storageRemove(key: string) {
  try { window.sessionStorage.removeItem(key); } catch { /* No-op. */ }
}
function initialStep(): AuthStep {
  const flow = storageGet(FLOW_KEY);
  return flow === "success" ? "success" : flow === "verify" ? "verify" : "auth";
}
function initialEmail() {
  return storageGet(PENDING_EMAIL_KEY) || storageGet(SUCCESS_EMAIL_KEY);
}
function messageFrom(cause: unknown, fallback: string) {
  if (cause instanceof Error && cause.message) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") return cause.message;
  return fallback;
}
function isExistingAccountError(cause: unknown) {
  if (!cause || typeof cause !== "object") return false;
  const candidate = cause as { code?: unknown; message?: unknown };
  const code = typeof candidate.code === "string" ? candidate.code.toLowerCase() : "";
  const message = typeof candidate.message === "string" ? candidate.message.toLowerCase() : "";
  return ["user_already_exists", "email_already_exists", "account_already_exists"].includes(code)
    || /email (is )?already (registered|in use|exists)|user already exists|account already exists|duplicate email/.test(message);
}

export default function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>(() => initialStep() === "success" ? "signUp" : "signIn");
  const [step, setStep] = useState<AuthStep>(initialStep);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [successEmail, setSuccessEmail] = useState(() => storageGet(SUCCESS_EMAIL_KEY));
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const codeInputs = useRef<Array<HTMLInputElement | null>>([]);
  const session = authClient.useSession();
  const resendSeconds = Math.max(0, Math.ceil((resendAt - clock) / 1000));
  const isVerification = step === "verify";
  const isSuccess = step === "success";

  // Recover the exact signup step after a refresh. A verified session created
  // during OTP verification is held on the success screen until the user
  // explicitly chooses Continue to sign in.
  useEffect(() => {
    const user = session.data?.user;
    if (!user?.email) return;

    setEmail(user.email);
    if (user.emailVerified === true && storageGet(FLOW_KEY) === "verify") {
      storageSet(FLOW_KEY, "success");
      storageSet(SUCCESS_EMAIL_KEY, user.email);
      storageRemove(PENDING_EMAIL_KEY);
      setSuccessEmail(user.email);
      setStep("success");
      setMode("signUp");
    } else if (user.emailVerified !== true) {
      storageSet(FLOW_KEY, "verify");
      storageSet(PENDING_EMAIL_KEY, user.email);
      setStep("verify");
      setMode("signUp");
    }
  }, [session.data?.user?.id, session.data?.user?.email, session.data?.user?.emailVerified]);

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  function startResendCooldown() {
    const now = Date.now();
    setClock(now);
    setResendAt(now + 60_000);
  }

  function showVerification(emailAddress: string, confirmation: string) {
    storageSet(FLOW_KEY, "verify");
    storageSet(PENDING_EMAIL_KEY, emailAddress);
    storageRemove(SUCCESS_EMAIL_KEY);
    setEmail(emailAddress);
    setCode("");
    setSuccessEmail("");
    setStep("verify");
    setMode("signUp");
    startResendCooldown();
    setNotice(confirmation);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    try {
      if (mode === "signUp") {
        const normalizedEmail = email.trim().toLowerCase();
        storageSet(FLOW_KEY, "verify");
        storageSet(PENDING_EMAIL_KEY, normalizedEmail);

        const result = await authClient.signUp.email({
          email: normalizedEmail,
          password,
          name: name.trim(),
        });

        if (result.error) {
          // The first setup attempt may already have created this address
          // before the browser left the signup screen. Continue the same
          // Create account → Verify code journey by sending a fresh OTP.
          if (!isExistingAccountError(result.error)) throw result.error;
          const resend = await authClient.emailOtp.sendVerificationOtp({
            email: normalizedEmail,
            type: "email-verification",
          });
          if (resend.error) throw resend.error;
          showVerification(normalizedEmail, "Your account is already set up. We’ve sent a fresh verification code to continue.");
        } else {
          showVerification(normalizedEmail, "Your verification code is on its way. Check your inbox and spam folder.");
        }
      } else {
        const result = await authClient.signIn.email({ email: email.trim(), password });
        if (result.error) throw result.error;
        storageRemove(FLOW_KEY);
        storageRemove(PENDING_EMAIL_KEY);
        storageRemove(SUCCESS_EMAIL_KEY);
        window.location.reload();
      }
    } catch (cause) {
      if (mode === "signUp" && storageGet(FLOW_KEY) === "verify") {
        storageRemove(FLOW_KEY);
        storageRemove(PENDING_EMAIL_KEY);
      }
      setError(messageFrom(cause, "We couldn’t complete that request. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.length !== 6) {
      setError("Enter all six digits from your email.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const result = await authClient.emailOtp.verifyEmail({
        email: email.trim(),
        otp: code,
      });
      if (result.error) throw result.error;

      // Set this before sign-out so Root never replaces the confirmation step
      // with the protected admin workspace if verification creates a session.
      storageSet(FLOW_KEY, "success");
      storageSet(SUCCESS_EMAIL_KEY, email.trim());
      storageRemove(PENDING_EMAIL_KEY);
      setSuccessEmail(email.trim());
      const currentSession = await authClient.getSession();
      if (currentSession.data?.session) await authClient.signOut().catch(() => undefined);
      setStep("success");
      setCode("");
      setNotice("");
    } catch (cause) {
      setError(messageFrom(cause, "That code couldn’t be verified. Check it and try again."));
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (busy || resendSeconds > 0) return;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: "email-verification",
      });
      if (result.error) throw result.error;
      startResendCooldown();
      setNotice("A fresh verification code has been sent. Use the newest email.");
    } catch (cause) {
      setError(messageFrom(cause, "We couldn’t resend the code. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  function updateCode(index: number, value: string) {
    const digits = value.replace(/\\D/g, "");
    if (digits.length > 1) {
      const next = digits.slice(0, 6);
      setCode(next);
      codeInputs.current[Math.min(next.length, 5)]?.focus();
      return;
    }
    const next = code.split("");
    next[index] = digits.slice(-1);
    const updated = next.join("").slice(0, 6);
    setCode(updated);
    if (digits && index < 5) codeInputs.current[index + 1]?.focus();
  }

  function handleCodeKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !code[index] && index > 0) codeInputs.current[index - 1]?.focus();
    if (event.key === "ArrowLeft" && index > 0) codeInputs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < 5) codeInputs.current[index + 1]?.focus();
  }

  async function continueToSignIn() {
    setBusy(true);
    setError("");
    try {
      const currentSession = await authClient.getSession();
      if (currentSession.data?.session) {
        const result = await authClient.signOut();
        if (result.error) throw result.error;
      }
      storageRemove(FLOW_KEY);
      storageRemove(PENDING_EMAIL_KEY);
      storageRemove(SUCCESS_EMAIL_KEY);
      setEmail(successEmail || email);
      setPassword("");
      setCode("");
      setStep("auth");
      setMode("signIn");
      setNotice("Your email is verified. Sign in to continue to the HOTS administrator workspace.");
    } catch (cause) {
      setError(messageFrom(cause, "Your email is verified, but we couldn’t finish signing out. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  function backToAccountDetails() {
    storageRemove(FLOW_KEY);
    storageRemove(PENDING_EMAIL_KEY);
    setStep("auth");
    setMode("signUp");
    setCode("");
    setError("");
    setNotice("");
  }

  return (
    <main className="auth-shell">
      <div className="auth-ambient auth-ambient-one" aria-hidden="true" />
      <div className="auth-ambient auth-ambient-two" aria-hidden="true" />
      <div className="auth-ambient auth-ambient-three" aria-hidden="true" />

      <header className="auth-header">
        <div className="auth-brand">
          <div className="auth-logo">H</div>
          <div className="auth-brand-copy">
            <b>HOTS Exam Desk</b>
            <small>EXAMINATION MANAGEMENT</small>
          </div>
        </div>
        <div className="auth-header-secure"><ShieldCheck size={15} /> Secure administrator access</div>
      </header>

      <div className="auth-layout">
        <section className="auth-story">
          <span className="auth-story-eyebrow"><Sparkles size={14} /> EXAM OPERATIONS, IN ONE PLACE</span>
          <h1>Every examination.<br /><em>Under control.</em></h1>
          <p className="auth-story-copy">Prepare question banks, manage candidates and oversee live examinations from one secure workspace.</p>
          <div className="auth-feature-list">
            <div><span className="auth-feature-icon"><CheckCircle2 size={16} /></span><span><b>Structured assessments</b><small>Courses, questions and exam settings in one place.</small></span></div>
            <div><span className="auth-feature-icon"><CheckCircle2 size={16} /></span><span><b>Live examination oversight</b><small>Monitor active candidates and invigilation activity.</small></span></div>
            <div><span className="auth-feature-icon"><CheckCircle2 size={16} /></span><span><b>Verified administrator access</b><small>Your workspace is protected before data is shown.</small></span></div>
          </div>
          <div className="auth-story-foot"><LockKeyhole size={15} /> A private workspace for authorised examination administrators.</div>
        </section>

        <section className="auth-card glass-surface" aria-labelledby="auth-title">
          <div className="auth-card-top">
            <span className="auth-card-kicker"><ShieldCheck size={13} /> HOTS ADMIN PORTAL</span>
            <span className="auth-card-mark">H</span>
          </div>

          <div className="auth-intro">
            <h2 id="auth-title">{isSuccess ? "Email verified." : isVerification ? "Check your inbox." : mode === "signIn" ? "Welcome back." : "Create your account."}</h2>
            <p>
              {isSuccess
                ? <>Your email address <strong>{successEmail || email}</strong> is confirmed. Your account is ready for secure sign-in.</>
                : isVerification
                  ? <>We sent a six-digit verification code to <strong>{email}</strong>. Enter it below to finish setting up your account.</>
                  : mode === "signIn"
                    ? "Sign in to manage examinations, question banks and live sessions."
                    : "Create the administrator account for your examination workspace."}
            </p>
          </div>

          {isSuccess ? (
            <div className="auth-success-panel" role="status">
              <div className="auth-success-icon"><MailCheck size={25} /></div>
              <b>Your email is confirmed</b>
              <span>That’s it. Your account is verified. Continue to sign in.</span>
              {error && <div className="auth-alert auth-alert-error" role="alert">{error}</div>}
              <button className="auth-submit" type="button" onClick={() => void continueToSignIn()} disabled={busy}>
                {busy ? "Please wait…" : "Continue to login"} <ArrowRight size={17} />
              </button>
            </div>
          ) : (
            <form className="auth-form" onSubmit={isVerification ? verify : submit}>
              {isVerification ? (
                <>
                  <div className="auth-code-label"><label htmlFor="verification-digit-0">Verification code</label><span>6 digits</span></div>
                  <div className="auth-code-grid" role="group" aria-label="Six-digit verification code">
                    {Array.from({ length: 6 }, (_, index) => (
                      <input
                        key={index}
                        ref={(node) => { codeInputs.current[index] = node; }}
                        id={index === 0 ? "verification-digit-0" : undefined}
                        aria-label={"Verification digit " + (index + 1)}
                        inputMode="numeric"
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        pattern="[0-9]*"
                        maxLength={6}
                        value={code[index] ?? ""}
                        onChange={(event) => updateCode(index, event.target.value)}
                        onKeyDown={(event) => handleCodeKeyDown(index, event)}
                        onFocus={(event) => event.currentTarget.select()}
                      />
                    ))}
                  </div>
                  <p className="auth-code-hint">Enter the six-digit code from your latest email.</p>
                </>
              ) : (
                <>
                  {mode === "signUp" && (
                    <label className="auth-field">
                      <span>Full name</span>
                      <input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Enter your full name" required minLength={2} maxLength={100} />
                    </label>
                  )}
                  <label className="auth-field">
                    <span>Email address</span>
                    <input autoComplete="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required maxLength={320} />
                  </label>
                  <label className="auth-field">
                    <span>Password</span>
                    <div className="auth-password-field">
                      <input
                        autoComplete={mode === "signIn" ? "current-password" : "new-password"}
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder={mode === "signUp" ? "Create a password" : "Enter your password"}
                        required
                        minLength={8}
                        maxLength={128}
                      />
                      <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {mode === "signUp" && <small className="auth-field-hint">Use at least 8 characters.</small>}
                  </label>
                </>
              )}

              {error && <div className="auth-alert auth-alert-error" role="alert">{error}</div>}
              {notice && <div className="auth-alert auth-alert-notice" role="status">{notice}</div>}

              <button className="auth-submit" type="submit" disabled={busy || (isVerification && code.length !== 6)}>
                {busy ? "Please wait…" : isVerification ? "Verify email" : mode === "signIn" ? "Sign in to admin" : "Create account"}
                {!busy && <ArrowRight size={17} />}
              </button>
            </form>
          )}

          {!isSuccess && (
            <div className="auth-switch">
              {isVerification ? (
                <>
                  <span>Didn't receive the email?</span>
                  <button type="button" disabled={busy || resendSeconds > 0} onClick={resendCode}>
                    {resendSeconds > 0 ? "Resend in " + Math.floor(resendSeconds / 60) + ":" + String(resendSeconds % 60).padStart(2, "0") : "Resend code"}
                  </button>
                  <button type="button" className="auth-secondary-link" disabled={busy} onClick={backToAccountDetails}>Back to account details</button>
                </>
              ) : (
                <>
                  <span>{mode === "signIn" ? "New to HOTS Exam Desk?" : "Already have an account?"}</span>
                  <button type="button" onClick={() => { setMode(mode === "signIn" ? "signUp" : "signIn"); setError(""); setNotice(""); }}>
                    {mode === "signIn" ? "Create account" : "Sign in"}
                  </button>
                </>
              )}
            </div>
          )}

          <div className="auth-card-foot"><LockKeyhole size={14} /> Your session is checked before administrator data is returned.</div>
        </section>
      </div>

      <footer className="auth-footer"><span>HOTS Exam Desk</span><span>Secure examination administration</span><span>© {new Date().getFullYear()} HOTS</span></footer>
    </main>
  );
}
