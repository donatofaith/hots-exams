import { useState,type FormEvent } from "react";
import { Activity,ArrowRight,Eye,EyeOff,LockKeyhole,ShieldCheck } from "lucide-react";
import { authClient } from "./auth-client";
export default function AuthScreen(){
 const [mode,setMode]=useState<"signIn"|"signUp">("signIn"),[step,setStep]=useState<"auth"|"verify">("auth");
 const [name,setName]=useState(""),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[code,setCode]=useState("");
 const [show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(mode==="signUp"){
    await authClient.signUp.email({email:email.trim(),password,name:name.trim()});
    setStep("verify");setNotice("Enter the six-digit verification code sent to your email.");
   }else{
    await authClient.signIn.email({email:email.trim(),password});
    window.location.reload();
   }
  }catch(cause){setError(cause instanceof Error?cause.message:"Authentication failed. Try again.");}
  finally{setBusy(false);}
 }
 async function verify(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   await authClient.emailOtp.verifyEmail({email:email.trim(),otp:code.trim()});
   setStep("auth");setMode("signIn");setPassword("");setCode("");setNotice("Email verified. Sign in to continue.");
  }catch(cause){setError(cause instanceof Error?cause.message:"Verification failed. Check the code and try again.");}
  finally{setBusy(false);}
 }
 async function resendCode(){
  setBusy(true);setError("");setNotice("");
  try{await authClient.emailOtp.sendVerificationOtp({email:email.trim(),type:"email-verification"});setNotice("A new verification code has been sent.");}
  catch(cause){setError(cause instanceof Error?cause.message:"Could not resend the verification code.");}
  finally{setBusy(false);}
 }
 return <main className="auth-shell"><div className="auth-backdrop"><span/><span/><span/></div>
  <section className="auth-card">
   <div className="auth-brand"><div className="auth-logo">H</div><div><b>HOTS Exam Desk</b><small>CBT ADMINISTRATION</small></div></div>
   <div className="auth-intro"><span className="auth-kicker"><ShieldCheck size={13}/> SECURE ADMIN ACCESS</span><h1>{step==="verify"?"Verify your email.":mode==="signIn"?"Welcome back.":"Create your account."}</h1>
    <p>{step==="verify"?"Enter the six-digit code sent to "+email+".":mode==="signIn"?"Sign in to manage examinations, question banks and live sessions.":"Register the administrator account. Only an authorised account can access the workspace."}</p></div>
   <form className="auth-form" onSubmit={step==="verify"?verify:submit}>
    {step==="verify"?<label>Verification code<input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value.replace(/\\D/g,"").slice(0,6))} placeholder="6-digit code" required minLength={6} maxLength={6}/></label>:<>
     {mode==="signUp"&&<label>Full name<input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your full name" required minLength={2}/></label>}
     <label>Email address<input autoComplete="email" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@example.com" required/></label>
     <label>Password<div className="password-field"><input autoComplete={mode==="signIn"?"current-password":"new-password"} type={show?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" required minLength={8}/><button type="button" onClick={()=>setShow(v=>!v)} aria-label={show?"Hide password":"Show password"}>{show?<EyeOff size={16}/>:<Eye size={16}/>}</button></div></label>
    </>}
    {error&&<div className="auth-error">{error}</div>}{notice&&<div className="auth-notice">{notice}</div>}
    <button className="auth-submit" disabled={busy}>{busy?"Please wait...":step==="verify"?"Verify email":mode==="signIn"?"Sign in to admin":"Create account"}<ArrowRight size={16}/></button>
   </form>
   {step==="verify"?<div className="auth-switch"><button disabled={busy} onClick={resendCode}>Resend code</button> · <button onClick={()=>{setStep("auth");setMode("signIn");setCode("");setError("");}}>Back to sign in</button></div>:<div className="auth-switch">{mode==="signIn"?"First time setting up the admin account?":"Already registered?"} <button onClick={()=>{setMode(mode==="signIn"?"signUp":"signIn");setError("");setNotice("");}}>{mode==="signIn"?"Create account":"Sign in"}</button></div>}
   <div className="auth-foot"><LockKeyhole size={13}/> Your session is verified before admin data is returned.</div>
  </section>
  <div className="auth-side"><div className="auth-side-icon"><Activity size={22}/></div><span>EXAMINATION OPERATIONS</span><h2>One workspace.<br/>Every examination.</h2><p>Prepare assessments, manage candidates and oversee live sessions from one secure administration desk.</p><div className="auth-side-rule"/><div className="auth-side-meta"><span><i/> Protected admin workspace</span><span>HOTS · CBT platform</span></div></div>
 </main>;
}
