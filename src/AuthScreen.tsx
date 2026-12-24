import { useState,type FormEvent } from "react";
import { Activity,ArrowRight,Eye,EyeOff,LockKeyhole,ShieldCheck } from "lucide-react";
import { authClient } from "./auth-client";
export default function AuthScreen(){
 const [mode,setMode]=useState<"signIn"|"signUp">("signIn"),[name,setName]=useState(""),[email,setEmail]=useState(""),[password,setPassword]=useState("");
 const [show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(mode==="signUp"){
    const result=await authClient.signUp.email({email:email.trim(),password,name:name.trim()});
    if(result.error)throw new Error(result.error.message||"Account registration failed.");
    setNotice("Account created. Check your email to verify it, then sign in. Administrator access is limited to the configured administrator address.");
    setMode("signIn");
   }else{
    const result=await authClient.signIn.email({email:email.trim(),password});
    if(result.error)throw new Error(result.error.message||"Sign-in failed.");
    window.location.reload();
   }
  }catch(cause){setError(cause instanceof Error?cause.message:"Authentication failed. Try again.");}
  finally{setBusy(false);}
 }
 return <main className="auth-shell"><div className="auth-backdrop"><span/><span/><span/></div>
  <section className="auth-card">
   <div className="auth-brand"><div className="auth-logo">H</div><div><b>HOTS Exam Desk</b><small>CBT ADMINISTRATION</small></div></div>
   <div className="auth-intro"><span className="auth-kicker"><ShieldCheck size={13}/> SECURE ADMIN ACCESS</span><h1>{mode==="signIn"?"Welcome back.":"Create your account."}</h1>
    <p>{mode==="signIn"?"Sign in to manage examinations, question banks and live sessions.":"Register the administrator account. Only an authorised account can access the workspace."}</p></div>
   <form className="auth-form" onSubmit={submit}>
    {mode==="signUp"&&<label>Full name<input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your full name" required minLength={2}/></label>}
    <label>Email address<input autoComplete="email" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@example.com" required/></label>
    <label>Password<div className="password-field"><input autoComplete={mode==="signIn"?"current-password":"new-password"} type={show?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" required minLength={8}/><button type="button" onClick={()=>setShow(v=>!v)} aria-label={show?"Hide password":"Show password"}>{show?<EyeOff size={16}/>:<Eye size={16}/>}</button></div></label>
    {error&&<div className="auth-error">{error}</div>}{notice&&<div className="auth-notice">{notice}</div>}
    <button className="auth-submit" disabled={busy}>{busy?"Please wait...":mode==="signIn"?"Sign in to admin":"Create account"}<ArrowRight size={16}/></button>
   </form>
   <div className="auth-switch">{mode==="signIn"?"First time setting up the admin account?":"Already registered?"} <button onClick={()=>{setMode(mode==="signIn"?"signUp":"signIn");setError("");setNotice("");}}>{mode==="signIn"?"Create account":"Sign in"}</button></div>
   <div className="auth-foot"><LockKeyhole size={13}/> Your session is verified before admin data is returned.</div>
  </section>
  <div className="auth-side"><div className="auth-side-icon"><Activity size={22}/></div><span>EXAMINATION OPERATIONS</span><h2>One workspace.<br/>Every examination.</h2><p>Prepare assessments, manage candidates and oversee live sessions from one secure administration desk.</p><div className="auth-side-rule"/><div className="auth-side-meta"><span><i/> Protected admin workspace</span><span>HOTS · CBT platform</span></div></div>
 </main>;
}