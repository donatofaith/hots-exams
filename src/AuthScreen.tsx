import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, MailCheck, ShieldCheck, Sparkles } from "lucide-react";
import { authClient } from "./auth-client";

type AuthMode = "signIn" | "signUp";
type AuthStep = "auth" | "requestVerification" | "verify" | "success";

function messageFrom(cause: unknown, fallback: string) {
  if (cause instanceof Error && cause.message) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") return cause.message;
  return fallback;
}

export default function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>("signIn");
  const [step, setStep] = useState<AuthStep>("auth");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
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

  // If the browser navigates or refreshes after sign-up, recover the OTP step
  // from the still-unverified Neon Auth user instead of showing the login form.
  useEffect(() => {
    const user = session.data?.user;
    if (user && user.emailVerified !== true) {
      setEmail(user.email ?? "");
      setMode("signUp");
      setStep("verify");
      setNotice("Your account is waiting for email verification. Enter the six-digit code we sent you.");
    }
  }, [session.data?.user?.id, session.data?.user?.email, session.data?.user?.emailVerified]);

  const resendSeconds = Math.max(0, Math.ceil((resendAt - clock) / 1000));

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    try {
      if (mode === "signUp") {
        const result = await authClient.signUp.email({
          email: email.trim(),
          password,
          name: name.trim(),
        });
        if (result.error) throw result.error;
        setCode("");
        startResendCooldown();
        setStep("verify");
        setNotice("Your verification code is on its way. Check your inbox and spam folder.");
      } else {
        const result = await authClient.signIn.email({ email: email.trim(), password });
        if (result.error) throw result.error;
        window.location.reload();
      }
    } catch (cause) {
      setError(messageFrom(cause, "We couldn't complete that request. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function requestVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: "email-verification",
      });
      if (result.error) throw result.error;
      setCode("");
      startResendCooldown();
      setStep("verify");
      setNotice("A fresh verification code has been sent. Check your inbox and spam folder.");
    } catch (cause) {
      setError(messageFrom(cause, "We couldn't send a verification code. Check the email address and try again."));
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

      // Keep verification separate from login, even if Neon has an existing
      // sign-up session in this browser.
      await authClient.signOut().catch(() => undefined);
      setStep("success");
      setCode("");
    } catch (cause) {
      setError(messageFrom(cause, "That code couldn't be verified. Check it and try again."));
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
      setNotice("A fresh verification code has been sent.");
    } catch (cause) {
      setError(messageFrom(cause, "We couldn't resend the code. Please try again."));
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
    if (event.key === "Backspace" && !code[index] && index > 0) {
      codeInputs.current[index - 1]?.focus();
    }
    if (event.key === "ArrowLeft" && index > 0) codeInputs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < 5) codeInputs.current[index + 1]?.focus();
  }

  function returnToSignIn() {
    setStep("auth");
    setMode("signIn");
    setPassword("");
    setCode("");
    setError("");
    setNotice("Your email is verified. Sign in to open the HOTS administrator workspace.");
  }

  const isRequestVerification = step === "requestVerification";
  const isVerification = step === "verify";
  const isSuccess = step === "success";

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
          <p className="auth-story-copy">
            Prepare question banks, manage candidates and oversee live examinations from one secure workspace.
          </p>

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
            <h2 id="auth-title">
              {isSuccess ? "Email verified." : isVerification ? "Check your inbox." : isRequestVerification ? "Verify your account." : mode === "signIn" ? "Welcome back." : "Create your account."}
            </h2>
            <p>
              {isSuccess
                ? "Your email address is confirmed. Your account is ready for secure sign-in."
                : isVerification
                  ? <>We sent a six-digit verification code to <strong>{email}</strong>. Enter it below to finish setting up your account.</>
                  : isRequestVerification
                    ? "Enter the email address you registered with. We'll send a fresh verification code."
                    : mode === "signIn"
                    ? "Sign in to manage examinations, question banks and live sessions."
                    : "Create the administrator account for your examination workspace."}
            </p>
          </div>

          {isSuccess ? (
            <div className="auth-success-panel" role="status">
              <div className="auth-success-icon"><MailCheck size={25} /></div>
              <b>Your email is confirmed</b>
              <span>Continue to sign in with the password you just created.</span>
              <button className="auth-submit" type="button" onClick={returnToSignIn}>
                Continue to sign in <ArrowRight size={17} />
              </button>
            </div>
          ) : (
            <form className="auth-form" onSubmit={isVerification ? verify : isRequestVerification ? requestVerification : submit}>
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
                        required={index === 0}
                      />
                    ))}
                  </div>
                  <p className="auth-code-hint">The code expires for security. Use the newest email if you requested another one.</p>
                </>
              ) : isRequestVerification ? (
                <label className="auth-field">
                  <span>Email address</span>
                  <input autoComplete="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required maxLength={320} />
                </label>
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
                {busy ? "Please wait…" : isVerification ? "Verify email" : isRequestVerification ? "Send verification code" : mode === "signIn" ? "Sign in to admin" : "Create account"}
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
                  <button type="button" className="auth-secondary-link" disabled={busy} onClick={() => { setStep("requestVerification"); setCode(""); setError(""); setNotice(""); }}>Use another email</button>
                </>
              ) : isRequestVerification ? (
                <button type="button" onClick={() => { setStep("auth"); setMode("signIn"); setError(""); setNotice(""); }}>Back to sign in</button>
              ) : (
                <>
                  <span>{mode === "signIn" ? "Setting up the administrator account?" : "Already have an account?"}</span>
                  <button type="button" onClick={() => { setMode(mode === "signIn" ? "signUp" : "signIn"); setError(""); setNotice(""); }}>
                    {mode === "signIn" ? "Create account" : "Sign in"}
                  </button>
                  {mode === "signIn" && <button type="button" className="auth-secondary-link" onClick={() => { setStep("requestVerification"); setError(""); setNotice(""); }}>Verify an existing account</button>}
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
