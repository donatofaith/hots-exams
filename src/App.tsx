import { useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type ReactNode } from "react";
import { adminRequest } from "./api";
import { authClient } from "./auth-client";
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Bell, BookOpen,
  CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, Clock3,
  FileQuestion, Filter, Flag, GraduationCap, LayoutDashboard, LockKeyhole,
  Menu, MoreHorizontal, Plus, Search, Settings2, ShieldCheck, Signal, PanelLeftClose, PanelLeftOpen, LogOut, UserRoundCog, FileSpreadsheet, Save,
  Users, Wifi, WifiOff, X, BarChart3, ClipboardCheck, MonitorCheck,
  FileText, RefreshCw, Target, UserRound, CalendarClock, Download
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Page = "overview" | "courses" | "questions" | "exams" | "monitoring" | "students" | "results" | "settings";
type Course = { id: string; code: string; name: string; questions: number; students: number };
type Question = { id: string; course: string; topic: string; prompt: string; type: string; marks: number; difficulty: string; answer?: any; options?: any[] };
type Exam = { id: string; title: string; course: string; opens: string; closes: string; duration: number; count: number; total: number; scoreMode: string; status: string };
type Candidate = { id: string; name: string; reg: string; exam?: string; answered: number; total: number; progress: number; elapsed: string; connection: string; saved: string; events: number; status: string };
type Student = {recordId?:string;name:string;id:string;email:string;courses:number;status:string};

const navigation: {title:string;items:{id:Page;label:string;icon:LucideIcon;badge?:string}[]}[] = [
  {title:"EXAMINATION MANAGEMENT",items:[{id:"overview",label:"Overview",icon:LayoutDashboard},{id:"courses",label:"Courses",icon:BookOpen},{id:"questions",label:"Question bank",icon:FileQuestion},{id:"exams",label:"Examinations",icon:ClipboardCheck}]},
  {title:"EXAMINATION OPERATIONS",items:[{id:"monitoring",label:"Live monitoring",icon:MonitorCheck},{id:"students",label:"Students",icon:Users},{id:"results",label:"Results & marking",icon:BarChart3}]},
  {title:"WORKSPACE",items:[{id:"settings",label:"Settings",icon:Settings2}]}
];

function formatDate(date:string) {
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return date || "Not set";
  return new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Africa/Lagos"}).format(value);
}
function downloadCsv(name:string, content:string) {
  const url = URL.createObjectURL(new Blob([content],{type:"text/csv;charset=utf-8"}));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
function parseCsv(text:string):string[][] {
  const rows:string[][]=[]; let row:string[]=[]; let cell=""; let quoted=false;
  const input=text.replace(/^\uFEFF/,"");
  for(let i=0;i<input.length;i++){
    const ch=input[i];
    if(ch === '"' && quoted && input[i+1] === '"'){cell+='"';i++;}
    else if(ch === '"'){quoted=!quoted;}
    else if(ch === "," && !quoted){row.push(cell);cell="";}
    else if((ch === "\n" || ch === "\r") && !quoted){if(ch === "\r" && input[i+1] === "\n")i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell="";}
    else cell+=ch;
  }
  row.push(cell);if(row.some(v=>v.trim()))rows.push(row);return rows;
}
function Pill({children,tone="neutral"}:{children:ReactNode;tone?:string}) {
  return <span className={"pill pill-"+tone}><i/>{children}</span>;
}
function Progress({value}:{value:number}) {
  return <div className="progress"><span style={{width:Math.max(0,Math.min(100,value))+"%"}}/></div>;
}
function App() {
  const [page,setPage]=useState<Page>("overview");
  const [courses,setCourses]=useState<Course[]>([]);
  const [questions,setQuestions]=useState<Question[]>([]);
  const [exams,setExams]=useState<Exam[]>([]);
  const [candidates,setCandidates]=useState<Candidate[]>([]);
  const [students,setStudents]=useState<Student[]>([]);
  const [results,setResults]=useState<any>(null);
  const [invigilationEvents,setInvigilationEvents]=useState<any[]>([]);
  const [dataLoading,setDataLoading]=useState(true);
  const [dataError,setDataError]=useState("");

  useEffect(()=>{
    let active=true;
    async function load(){
      setDataLoading(true);setDataError("");
      try{
        const [courseData,questionData,examData,studentData,monitorData,resultData,settingsData]=await Promise.all([
          adminRequest<{data:any[]}>("/api/admin/courses"),
          adminRequest<{data:any[]}>("/api/admin/questions"),
          adminRequest<{data:any[]}>("/api/admin/exams"),
          adminRequest<{data:any[]}>("/api/admin/students"),
          adminRequest<{data:any[];events:any[]}>("/api/admin/monitoring"),
          adminRequest<{data:any}>("/api/admin/results"),
          adminRequest<{data:any}>("/api/admin/settings")
        ]);
        if(!active)return;
        setCourses(courseData.data.map(c=>({id:c.id,code:c.code,name:c.name,questions:Number(c.questions||0),students:Number(c.students||0)})));
        setQuestions(questionData.data.map(q=>({id:q.id,course:q.courseCode,topic:q.topic,prompt:q.prompt,answer:q.answerPayload,options:q.options||[],type:({single_choice:"Multiple choice",multiple_select:"Multiple select",true_false:"True / false",short_answer:"Short answer",essay:"Essay"} as Record<string,string>)[q.questionType]||q.questionType,marks:Number(q.marks),difficulty:String(q.difficulty||"medium").replace(/^./,v=>v.toUpperCase())})));
        setExams(examData.data.map(e=>({id:e.id,title:e.title,course:e.course,opens:e.opens||"",closes:e.closes||"",duration:Number(e.duration||0),count:Number(e.count||0),total:Number(e.total||0),scoreMode:e.scoreMode,status:String(e.status||"draft").replace(/^./,v=>v.toUpperCase())})));
        setStudents(studentData.data.map(p=>({recordId:p.id,name:p.name,id:p.studentId,email:p.email,courses:Number(p.courses||0),status:String(p.status||"pending").replace(/^./,v=>v.toUpperCase())})));
        setCandidates(monitorData.data.map((p:any)=>({id:p.id,name:p.name,reg:p.registrationNumber,exam:p.exam,answered:Number(p.answered||0),total:Number(p.total||0),progress:Number(p.progress||0),elapsed:new Date((Number(p.elapsedSeconds)||0)*1000).toISOString().slice(11,19),connection:p.connection,saved:p.lastSavedAt?new Date(p.lastSavedAt).toLocaleTimeString():"—",events:Number(p.flags||0),status:String(p.status||"").replace(/^./,v=>v.toUpperCase())})));
        setResults(resultData.data);setInvigilationEvents(monitorData.events||[]);setAdminSettings(settingsData.data||{});
      }catch(error){if(active)setDataError(error instanceof Error?error.message:"Could not load examination records.");}
      finally{if(active)setDataLoading(false);}
    }
    load();
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{
      try{
        const [monitorData,resultData]=await Promise.all([
          adminRequest<{data:any[];events:any[]}>("/api/admin/monitoring"),
          adminRequest<{data:any}>("/api/admin/results")
        ]);
        if(!active)return;
        setCandidates(monitorData.data.map((p:any)=>({id:p.id,name:p.name,reg:p.registrationNumber,exam:p.exam+" · "+p.courseCode,answered:Number(p.answered||0),total:Number(p.total||0),progress:Number(p.progress||0),elapsed:new Date((Number(p.elapsedSeconds)||0)*1000).toISOString().slice(11,19),connection:p.connection,saved:p.lastSavedAt?new Date(p.lastSavedAt).toLocaleTimeString():"—",events:Number(p.flags||0),status:String(p.status||"").replace(/^./,v=>v.toUpperCase())})));
        setInvigilationEvents(monitorData.events||[]);setResults(resultData.data);
      }catch{/* Keep the last successfully loaded records visible. */}
    };
    const timer=window.setInterval(refresh,15000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[]);
  const [search,setSearch]=useState("");
  const [courseFilter,setCourseFilter]=useState("All courses");
  const [modal,setModal]=useState<"course"|"question"|"exam"|"candidate"|null>(null);
  const [candidateFocus,setCandidateFocus]=useState<Candidate|null>(null);
  const [questionType,setQuestionType]=useState("Multiple choice");
  const [examQuestions,setExamQuestions]=useState("60");
  const [examMarks,setExamMarks]=useState("100");
  const [scoreMode,setScoreMode]=useState("normalise");
  const [randomise,setRandomise]=useState(true);
  const [shuffle,setShuffle]=useState(true);
  const [toast,setToast]=useState("");
  const [mobileOpen,setMobileOpen]=useState(false);
  const [sidebarCollapsed,setSidebarCollapsed]=useState(false);
  const [profileMenuOpen,setProfileMenuOpen]=useState(false);
  const [adminSettings,setAdminSettings]=useState<any>({adminDisplayName:"Super Admin",defaultQuestions:60,defaultTotal:100,defaultPass:40,defaultDuration:60,defaultAttempts:1,scoreMode:"normalise",randomise:true,shuffle:true,backtracking:true,showResultImmediately:false});
  const [settingsSaving,setSettingsSaving]=useState(false);
  const questionFile=useRef<HTMLInputElement>(null);
  const activeLabel=navigation.flatMap(group=>group.items).find(item=>item.id===page)?.label??"Overview";
  const totalQuestions=useMemo(()=>courses.reduce((n,c)=>n+c.questions,0),[courses]);
  const notify=(message:string)=>{setToast(message);window.setTimeout(()=>setToast(""),3200);};
  useEffect(()=>{
    if(!window.history.state?.hotsExamDesk){
      window.history.replaceState({hotsExamDesk:true,page:"overview"},"",window.location.href);
    }
    const handleBack=(event:PopStateEvent)=>{
      const next=event.state?.hotsExamDesk?event.state.page:"overview";
      const valid=navigation.flatMap(group=>group.items).some(item=>item.id===next);
      setPage(valid?next:"overview");
      setSearch("");
      setMobileOpen(false);
      setModal(null);
    };
    window.addEventListener("popstate",handleBack);
    return ()=>window.removeEventListener("popstate",handleBack);
  },[]);
  const go=(next:Page)=>{
    if(next===page)return;
    window.history.pushState({hotsExamDesk:true,page:next},"",window.location.href);
    setPage(next);setSearch("");setMobileOpen(false);
  };

  async function saveCourse(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const data=new FormData(event.currentTarget);
    const name=String(data.get("name")||"").trim();
    if(!name){notify("Enter a course title.");return;}
    if(courses.some(c=>c.name.toLowerCase()===name.toLowerCase())){notify("A course with this title already exists.");return;}
    try{
      const result=await adminRequest<{data:Course}>("/api/admin/courses",{method:"POST",body:JSON.stringify({name})});
      setCourses(current=>[...current,result.data]);setModal(null);notify("Course saved.");
    }catch(error){notify(error instanceof Error?error.message:"Course could not be saved.");}
  }
  async function saveQuestion(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const d=new FormData(event.currentTarget);
    const type=String(d.get("type")),marks=Number(d.get("marks")),prompt=String(d.get("prompt")||"").trim(),courseCode=String(d.get("course"));
    if(!prompt || !Number.isFinite(marks) || marks<=0){notify("Enter the question and valid marks.");return;}
    const options=["A","B","C","D"].map(key=>({key,text:String(d.get("option"+key)||"").trim()})).filter(o=>o.text);
    const payload:any={courseCode,topic:"General",prompt,type,marks,difficulty:String(d.get("difficulty")||"Medium"),options};
    if(type==="Essay")payload.markingNotes=String(d.get("markingNotes")||"");
    else payload.answer=String(d.get("answer")||"").trim();
    try{
      await adminRequest("/api/admin/questions",{method:"POST",body:JSON.stringify(payload)});
      const refreshed=await adminRequest<{data:any[]}>("/api/admin/questions");
      setQuestions(refreshed.data.map(q=>({id:q.id,course:q.courseCode,topic:q.topic,prompt:q.prompt,answer:q.answerPayload,options:q.options||[],type:({single_choice:"Multiple choice",multiple_select:"Multiple select",true_false:"True / false",short_answer:"Short answer",essay:"Essay"} as Record<string,string>)[q.questionType]||q.questionType,marks:Number(q.marks),difficulty:String(q.difficulty||"medium").replace(/^./,v=>v.toUpperCase())})));
      setCourses(current=>current.map(c=>c.code===courseCode?{...c,questions:c.questions+1}:c));
      setModal(null);notify("Question saved to the question bank.");
    }catch(error){notify(error instanceof Error?error.message:"Question could not be saved.");}
  }
  async function saveExam(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const d=new FormData(event.currentTarget);
    const count=Number(d.get("count")),total=Number(d.get("total")),duration=Number(d.get("duration"));
    const opens=String(d.get("opens")),closes=String(d.get("closes"));
    if(!count||count<1||!Number.isSafeInteger(count)||!total||total<=0||!duration||duration<1||new Date(closes)<=new Date(opens)){notify("Check questions, total marks, duration and examination dates.");return;}
    try{
      const result=await adminRequest<{data:any}>("/api/admin/exams",{method:"POST",body:JSON.stringify({title:String(d.get("title")),courseCode:String(d.get("course")),count,total,passScore:Number(d.get("passScore")??adminSettings.defaultPass??40),duration,opens,closes,scoreMode,maxAttempts:Number(d.get("attempts")||1),randomise,shuffle,backtracking:adminSettings.backtracking!==false,showResultImmediately:adminSettings.showResultImmediately===true})});
      const e=result.data;setExams(current=>[{id:e.id,title:e.title,course:e.course,opens:e.opens||"",closes:e.closes||"",duration:Number(e.duration),count:Number(e.count),total:Number(e.total),scoreMode:e.scoreMode,status:String(e.status).replace(/^./,v=>v.toUpperCase())},...current]);
      setModal(null);notify("Examination draft saved.");
    }catch(error){notify(error instanceof Error?error.message:"Examination could not be saved.");}
  }
  async function importQuestions(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];if(!file)return;
    const rows=parseCsv(await file.text());if(rows.length<2){notify("No question rows found.");event.target.value="";return;}
    const headers=rows[0].map(v=>v.trim().toLowerCase());const at=(key:string)=>headers.indexOf(key);
    const required=["course_title","question","type","correct_answer","marks"];
    const missing=required.filter(k=>at(k)<0);
    if(missing.length){notify("Missing columns: "+missing.join(", "));event.target.value="";return;}
    const additions:any[]=[];const errors:string[]=[];
    rows.slice(1).forEach((row,index)=>{
      const get=(key:string)=>String(row[at(key)]??"").trim();
      const courseTitle=get("course_title").toLowerCase(),courseCode=courses.find(c=>c.name.toLowerCase()===courseTitle)?.code||"",marks=Number(get("marks")),rawType=get("type").toLowerCase();
      const type=rawType==="true_false"?"True / false":rawType==="essay"?"Essay":rawType==="short_answer"?"Short answer":rawType==="multiple_select"?"Multiple select":"Multiple choice";
      const options=["A","B","C","D"].map(key=>({key,text:get("option_"+key.toLowerCase())})).filter(o=>o.text);
      if(!courses.some(c=>c.code.toUpperCase()===courseCode)||!get("question")||!get("correct_answer")||!Number.isFinite(marks)||marks<=0||(type==="Multiple choice"||type==="Multiple select")&&options.length<2){errors.push(String(index+2));return;}
      additions.push({courseCode,topic:"General",prompt:get("question"),type,marks,difficulty:get("difficulty")||"Medium",options,answer:get("correct_answer")});
    });
    try{
      if(additions.length)await adminRequest("/api/admin/questions",{method:"POST",body:JSON.stringify({questions:additions})});
      const refreshed=await adminRequest<{data:any[]}>("/api/admin/questions");
      setQuestions(refreshed.data.map(q=>({id:q.id,course:q.courseCode,topic:q.topic,prompt:q.prompt,type:({single_choice:"Multiple choice",multiple_select:"Multiple select",true_false:"True / false",short_answer:"Short answer",essay:"Essay"} as Record<string,string>)[q.questionType]||q.questionType,marks:Number(q.marks),difficulty:String(q.difficulty||"medium").replace(/^./,v=>v.toUpperCase())})));
      notify(additions.length+" question(s) saved; "+errors.length+" row(s) need correction.");
    }catch(error){notify(error instanceof Error?error.message:"Question import failed.");}
    event.target.value="";
  }
  const headings:Record<Page,{eyebrow:string;title:string;description:string}> = {
    overview:{eyebrow:"ADMINISTRATION",title:"Examination overview",description:"A clear view of your courses, assessments and examination activity."},
    courses:{eyebrow:"ACADEMIC SETUP",title:"Courses",description:"Organise courses that feed your question banks and examinations."},
    questions:{eyebrow:"QUESTION MANAGEMENT",title:"Question bank",description:"Maintain reusable questions by course, topic, type and difficulty."},
    exams:{eyebrow:"ASSESSMENT MANAGEMENT",title:"Examinations",description:"Build timed CBT papers and configure the marking scheme before publishing."},
    monitoring:{eyebrow:"EXAMINATION OPERATIONS",title:"Live monitoring",description:"Invigilator view within the admin dashboard. Monitor every active candidate and connection."},
    students:{eyebrow:"CANDIDATE MANAGEMENT",title:"Students",description:"Manage student records, course access and account readiness."},
    results:{eyebrow:"ASSESSMENT OUTCOMES",title:"Results & marking",description:"Review objective scores, mark theory responses and release approved results."},
    settings:{eyebrow:"WORKSPACE CONFIGURATION",title:"Settings",description:"Configure platform defaults and examination behaviour."}
  };
  function Header({action,actionLabel}:{action?:()=>void;actionLabel?:string}){
    const h=headings[page];return <div className="page-heading"><div><div className="eyebrow">{h.eyebrow}</div><h1>{h.title}</h1><p>{h.description}</p></div>{action&&<button className="btn btn-primary" onClick={action}><Plus size={16}/>{actionLabel}</button>}</div>;
  }
  function Stat({label,value,note,icon:Icon,tone="blue"}:{label:string;value:string;note:string;icon:LucideIcon;tone?:string}){
    return <div className="stat"><div className="stat-head"><span>{label}</span><i className={"stat-icon "+tone}><Icon size={18}/></i></div><strong>{value}</strong><small>{note}</small></div>;
  }
  function Connection({value}:{value:string}){
    const Icon=value==="Strong"?Wifi:value==="Weak"?Signal:WifiOff;
    return <span className={"connection "+value.toLowerCase()}><Icon size={14}/>{value}</span>;
  }
  function PreviewNote({title,children}:{title:string;children:string}){
    return <div className="preview-note"><AlertTriangle size={16}/><div><strong>{title}</strong><span>{children}</span></div><em>PREVIEW DATA</em></div>;
  }
  function Overview(){
    const now=Date.now();
    const activeCandidates=candidates.filter(c=>c.status==="In progress");
    const scheduledExams=exams.filter(e=>e.status==="Scheduled"||e.status==="Published");
    const upcoming=exams
      .filter(e=>e.opens&&new Date(e.opens).getTime()>=now&&(e.status==="Scheduled"||e.status==="Published"))
      .sort((a,b)=>new Date(a.opens).getTime()-new Date(b.opens).getTime())
      .slice(0,4);
    const resultSummary=results?.summary||{};
    const awaitingMarking=Number(resultSummary.awaitingMarking||0);
    const readyForReview=Number(resultSummary.readyForReview||0);
    const activeIds=new Set(activeCandidates.map(candidate=>candidate.id));
    const unreviewedFlags=invigilationEvents.filter((event:any)=>activeIds.has(event.attemptId)&&!event.reviewedAt&&["warning","critical"].includes(String(event.severity||"").toLowerCase()));
    const recentEvents=invigilationEvents.slice(0,3);
    const featuredCourses=[...courses].sort((a,b)=>b.questions-a.questions).slice(0,4);
    const dateLabel=new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Lagos"}).format(new Date());
    const openQuestionBank=()=>{
      if(!courses.length){go("courses");notify("Create a course before adding questions.");return;}
      setQuestionType("Multiple choice");setModal("question");
    };
    const createExam=()=>{
      if(!courses.length){go("courses");notify("Create a course before scheduling an examination.");return;}
      setExamQuestions(String(adminSettings.defaultQuestions??60));setExamMarks(String(adminSettings.defaultTotal??100));setScoreMode(adminSettings.scoreMode??"normalise");setRandomise(adminSettings.randomise!==false);setShuffle(adminSettings.shuffle!==false);setModal("exam");
    };
    return <div className="dashboard-page">
      <section className="dashboard-hero">
        <div className="dashboard-hero-top">
          <div className="dashboard-hero-copy">
            
            <h1>Examination control centre</h1>
            <p>Prepare question papers, oversee candidate sessions and move results through marking and release.</p>
          </div>
          <div className="dashboard-date"><CalendarDays size={17}/><span>{dateLabel}</span></div>
        </div>
        <div className="dashboard-hero-bottom">
          <div className="dashboard-hero-actions">
            <button className="btn btn-primary" onClick={createExam}><Plus size={16}/>Create examination</button>
            <button className="btn dashboard-secondary-action" onClick={openQuestionBank}><FileQuestion size={16}/>Add questions</button>
          </div>
          <div className="dashboard-live-indicator"><span className="dashboard-live-dot"/><strong>{activeCandidates.length}</strong> {activeCandidates.length===1?"candidate":"candidates"} currently taking an exam</div>
        </div>
      </section>

      {dataError&&<div className="dashboard-error"><AlertTriangle size={18}/><div><b>Dashboard data could not be loaded</b><span>{dataError}</span></div></div>}
      {dataLoading&&<div className="dashboard-loading"><span/><span/><span/><span/></div>}

      <section className="stats-grid dashboard-kpis grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Examination summary">
        <div className="stat dashboard-kpi"><div className="stat-head"><span>Courses</span><i className="stat-icon blue"><BookOpen size={19}/></i></div><strong>{courses.length}</strong><small>Active course records</small></div>
        <div className="stat dashboard-kpi"><div className="stat-head"><span>Question bank</span><i className="stat-icon violet"><FileQuestion size={19}/></i></div><strong>{totalQuestions.toLocaleString()}</strong><small>Reusable questions available</small></div>
        <div className="stat dashboard-kpi"><div className="stat-head"><span>Scheduled papers</span><i className="stat-icon amber"><CalendarClock size={19}/></i></div><strong>{scheduledExams.length}</strong><small>Published or scheduled examinations</small></div>
        <div className="stat dashboard-kpi"><div className="stat-head"><span>Active candidates</span><i className="stat-icon green"><Users size={19}/></i></div><strong>{activeCandidates.length}</strong><small>Currently taking an examination</small></div>
      </section>

      <section className="dashboard-main-grid grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,.9fr)] gap-5">
        <section className="panel dashboard-panel">
          <div className="dashboard-section-heading">
            <div><span className="dashboard-section-kicker">SESSION OVERSIGHT</span><h2>Candidate activity</h2><p>Students currently working on an examination.</p></div>
            <button className="dashboard-text-link" onClick={()=>go("monitoring")}>Open monitoring <ChevronRight size={16}/></button>
          </div>
          {activeCandidates.length===0?<div className="dashboard-empty-state"><span className="dashboard-empty-icon"><MonitorCheck size={22}/></span><b>No active examination sessions</b><p>When students start a published examination, their progress and connection status will appear here.</p><button className="dashboard-text-link" onClick={()=>go("exams")}>View examinations <ChevronRight size={15}/></button></div>:<div className="dashboard-candidate-list">{activeCandidates.slice(0,5).map(candidate=><div className="dashboard-candidate" key={candidate.id}>
            <span className="dashboard-avatar">{candidate.name.split(" ").map(part=>part[0]).join("").slice(0,2).toUpperCase()}</span>
            <div className="dashboard-candidate-person"><b>{candidate.name}</b><small>{candidate.exam||"Examination in progress"}</small></div>
            <div className="dashboard-candidate-progress"><div><span>Progress</span><b>{candidate.progress}%</b></div><Progress value={candidate.progress}/></div>
            <Pill tone={candidate.connection==="Strong"?"success":candidate.connection==="Weak"?"warning":"neutral"}>{candidate.connection}</Pill>
          </div>)}</div>}
          {activeCandidates.length>5&&<div className="dashboard-list-footer"><span>Showing 5 of {activeCandidates.length} active candidates</span><button className="dashboard-text-link" onClick={()=>go("monitoring")}>View all <ChevronRight size={14}/></button></div>}
        </section>

        <section className="panel dashboard-panel">
          <div className="dashboard-section-heading">
            <div><span className="dashboard-section-kicker">EXAM CALENDAR</span><h2>Upcoming examinations</h2><p>Next published papers by opening time.</p></div>
            <button className="dashboard-icon-link" onClick={()=>go("exams")} aria-label="View all examinations"><ChevronRight size={18}/></button>
          </div>
          {upcoming.length===0?<div className="dashboard-empty-state compact"><span className="dashboard-empty-icon"><CalendarDays size={21}/></span><b>No upcoming published papers</b><p>Scheduled examinations with a future opening time will be listed here.</p><button className="dashboard-text-link" onClick={createExam}>Schedule an examination <ChevronRight size={15}/></button></div>:<div className="dashboard-schedule-list">{upcoming.map(exam=>{
            const date=new Date(exam.opens);
            const courseName=courses.find(course=>course.code===exam.course)?.name||exam.course;
            return <article className="dashboard-schedule-item" key={exam.id}>
              <div className="dashboard-calendar-tile"><b>{new Intl.DateTimeFormat("en-GB",{day:"2-digit",timeZone:"Africa/Lagos"}).format(date)}</b><small>{new Intl.DateTimeFormat("en-GB",{month:"short",timeZone:"Africa/Lagos"}).format(date).toUpperCase()}</small></div>
              <div className="dashboard-schedule-details"><b>{exam.title}</b><span>{courseName}</span><small><Clock3 size={13}/>{formatDate(exam.opens)} <i/> {exam.duration} min · {exam.count} questions</small></div>
              <Pill tone={exam.status==="Scheduled"?"info":"success"}>{exam.status}</Pill>
            </article>;
          })}</div>}
        </section>
      </section>

      <section className="dashboard-lower-grid grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,.85fr)] gap-5">
        <section className="panel dashboard-panel">
          <div className="dashboard-section-heading">
            <div><span className="dashboard-section-kicker">ACADEMIC SETUP</span><h2>Course overview</h2><p>Question and student coverage across your courses.</p></div>
            <button className="dashboard-text-link" onClick={()=>go("courses")}>All courses <ChevronRight size={15}/></button>
          </div>
          {featuredCourses.length===0?<div className="dashboard-empty-state compact"><span className="dashboard-empty-icon"><BookOpen size={21}/></span><b>No courses have been created</b><p>Create your first course to organise questions and examinations.</p><button className="dashboard-text-link" onClick={()=>setModal("course")}>Create a course <ChevronRight size={15}/></button></div>:<div className="dashboard-course-list">{featuredCourses.map(course=><div className="dashboard-course-row" key={course.id}>
            <span className="dashboard-course-icon"><GraduationCap size={19}/></span>
            <div className="dashboard-course-main"><b>{course.name}</b><small>{course.students} enrolled students</small></div>
            <div className="dashboard-course-count"><b>{course.questions}</b><small>Questions</small></div>
            <button className="dashboard-icon-link" onClick={()=>{setCourseFilter(course.code);go("questions");}} aria-label={"Open question bank for "+course.name}><ChevronRight size={17}/></button>
          </div>)}</div>}
        </section>

        <section className="panel dashboard-panel dashboard-attention-panel">
          <div className="dashboard-section-heading">
            <div><span className="dashboard-section-kicker">REVIEW WORKFLOW</span><h2>Needs attention</h2><p>Items that may need an administrator's review.</p></div>
          </div>
          <div className="dashboard-attention-grid">
            <button className="dashboard-attention-item" onClick={()=>go("results")}><span className="dashboard-attention-icon amber"><FileText size={18}/></span><span><b>{awaitingMarking}</b><small>Awaiting marking</small></span><ChevronRight size={16}/></button>
            <button className="dashboard-attention-item" onClick={()=>go("results")}><span className="dashboard-attention-icon blue"><CheckCircle2 size={18}/></span><span><b>{readyForReview}</b><small>Ready for review</small></span><ChevronRight size={16}/></button>
            <button className="dashboard-attention-item" onClick={()=>go("monitoring")}><span className="dashboard-attention-icon rose"><Flag size={18}/></span><span><b>{unreviewedFlags.length}</b><small>Unreviewed invigilation flags</small></span><ChevronRight size={16}/></button>
          </div>
          <div className="dashboard-recent-heading"><b>Recent invigilation activity</b><button className="dashboard-text-link" onClick={()=>go("monitoring")}>Open log <ChevronRight size={14}/></button></div>
          {recentEvents.length===0?<p className="dashboard-no-events">No invigilation events have been recorded.</p>:<div className="dashboard-event-list">{recentEvents.map((event:any)=><div className="dashboard-event-row" key={event.id}>
            <span className={"dashboard-event-marker "+String(event.severity||"info").toLowerCase()}><Activity size={14}/></span>
            <div><b>{event.description||String(event.type||"Examination event").replaceAll("_"," ")}</b><small>{event.candidate||"Candidate"} · {formatDate(event.occurredAt)}</small></div>
          </div>)}</div>}
        </section>
      </section>

      <div className="dashboard-footer-note"><ShieldCheck size={16}/><span>Examination records, candidate progress and review counts are loaded from the HOTS database.</span><span className="dashboard-updated">{dataLoading?"Updating…":dataError?"Data unavailable":"Dashboard data loaded"}</span></div>
    </div>;
  }
  function Courses(){
    const visible=courses.filter(c=>c.name.toLowerCase().includes(search.toLowerCase()));
    return <><Header action={()=>setModal("course")} actionLabel="Add course"/><div className="toolbar"><div className="search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search courses by title"/></div><span className="toolbar-count">{visible.length} courses</span></div><div className="course-grid">{visible.map(c=><article className="course-card" key={c.id}><div className="course-card-head"><span>COURSE</span><button className="icon-btn"><MoreHorizontal size={17}/></button></div><h3>{c.name}</h3><div className="course-stats"><div><FileQuestion size={15}/><b>{c.questions}</b><small>Questions</small></div><div><Users size={15}/><b>{c.students}</b><small>Students</small></div></div><div className="course-foot"><Pill tone="success">Active</Pill><button className="link-button" onClick={()=>{setCourseFilter(c.code);go("questions");}}>Open question bank <ChevronRight size={13}/></button></div></article>)}</div></>;
  }
  function Questions(){
    const visible=questions.filter(q=>(courseFilter==="All courses"||q.course===courseFilter)&&(q.prompt+" "+(courses.find(c=>c.code===q.course)?.name||"")).toLowerCase().includes(search.toLowerCase()));
    return <><Header action={()=>setModal("question")} actionLabel="Add question"/><div className="toolbar"><div className="search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search questions or course titles"/></div><label className="filter"><Filter size={14}/><select value={courseFilter} onChange={e=>setCourseFilter(e.target.value)}><option>All courses</option>{courses.map(c=><option key={c.id} value={c.code}>{c.name}</option>)}</select><ChevronDown size={13}/></label><button className="btn btn-secondary" onClick={()=>downloadCsv("hots-question-import-template.csv","course_title,question,type,option_a,option_b,option_c,option_d,correct_answer,marks,difficulty\nIntroduction to Computing,Which component executes instructions?,single_choice,CPU,Monitor,Keyboard,Mouse,A,2,Medium\n")}><Download size={14}/> Import template</button><button className="btn btn-secondary" onClick={()=>downloadCsv("hots-question-bank.csv",[["Course title","Question","Type","Option A","Option B","Option C","Option D","Correct answer","Marks","Difficulty"],...visible.map((q:any)=>{const answer=q.answer?.correctOptionKeys?.join(",")??q.answer?.acceptedAnswers?.join("|")??(q.answer?.correctValue===true?"True":q.answer?.correctValue===false?"False":"");const options=q.options||[];return [courses.find(c=>c.code===q.course)?.name||q.course,q.prompt,q.type,...["A","B","C","D"].map(key=>options.find((o:any)=>o.key===key)?.text||""),answer,q.marks,q.difficulty];})].map(row=>row.map(v=>JSON.stringify(String(v??""))).join(",")).join("\n"))}><FileSpreadsheet size={14}/> Export questions</button><button className="btn btn-secondary" onClick={()=>questionFile.current?.click()}><ArrowUpFromLine size={14}/> Import CSV</button><input ref={questionFile} className="hidden" type="file" accept=".csv,text/csv" onChange={importQuestions}/></div><section className="panel table-panel"><div className="panel-heading"><div><h2>Question library</h2><p>{visible.length} questions in this view · answer keys are kept separate from the student question list</p></div><button className="link-button" onClick={()=>{setSearch("");setCourseFilter("All courses");}}>Clear filters</button></div><div className="table-wrap"><table><thead><tr><th>Question</th><th>Course</th><th>Type</th><th>Marks</th><th>Difficulty</th></tr></thead><tbody>{visible.map(q=><tr key={q.id}><td className="question-cell"><b>{q.prompt}</b><small>{q.id}</small></td><td><b>{courses.find(c=>c.code===q.course)?.name||"Unknown course"}</b></td><td>{q.type}</td><td><b>{q.marks}</b></td><td><span className={"difficulty "+q.difficulty.toLowerCase()}>{q.difficulty}</span></td></tr>)}</tbody></table>{visible.length===0&&<div className="empty"><FileQuestion size={23}/><b>No questions found</b><span>Try a different course or search.</span></div>}</div></section><div className="helper"><ShieldCheck size={15}/> Correct answers will be stored separately and never included in student question payloads.</div></>;
  }
  function Exams(){
    const visible=exams.filter(e=>(e.title+" "+e.course).toLowerCase().includes(search.toLowerCase()));
    async function publishExam(id:string){
      try{
        await adminRequest("/api/admin/exams",{method:"PATCH",body:JSON.stringify({id,action:"publish"})});
        const latest=await adminRequest<{data:any[]}>("/api/admin/exams");
        setExams(latest.data.map(e=>({id:e.id,title:e.title,course:e.course,opens:e.opens||"",closes:e.closes||"",duration:Number(e.duration||0),count:Number(e.count||0),total:Number(e.total||0),scoreMode:e.scoreMode,status:String(e.status||"draft").replace(/^./,v=>v.toUpperCase())})));
        notify("Examination published and student assignments created.");
      }catch(error){notify(error instanceof Error?error.message:"Examination could not be published.");}
    }
    return <><Header action={()=>{setExamQuestions(String(adminSettings.defaultQuestions??60));setExamMarks(String(adminSettings.defaultTotal??100));setScoreMode(adminSettings.scoreMode??"normalise");setRandomise(adminSettings.randomise!==false);setShuffle(adminSettings.shuffle!==false);setModal("exam");}} actionLabel="Create examination"/><div className="default-banner"><Target size={18}/><div><b>Default examination format</b><span>{adminSettings.defaultQuestions??60} questions · Final score out of {adminSettings.defaultTotal??100} · Saved platform defaults</span></div><button className="link-button" onClick={()=>go("settings")}>View defaults <ChevronRight size={13}/></button></div><div className="toolbar"><div className="search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search examinations"/></div><span className="toolbar-count">{visible.length} examinations</span></div><section className="panel table-panel"><div className="panel-heading"><div><h2>Examination schedule</h2><p>Draft, scheduled, live and completed papers</p></div></div><div className="table-wrap"><table><thead><tr><th>Examination</th><th>Course</th><th>Opens</th><th>Duration</th><th>Paper setup</th><th>Status</th><th/></tr></thead><tbody>{visible.map(e=><tr key={e.id}><td><b>{e.title}</b><small>{e.id}</small></td><td>{e.course}</td><td>{formatDate(e.opens)}</td><td>{e.duration} min</td><td><b>{e.count} questions</b><small>{e.total} total marks</small></td><td><Pill tone={e.status==="Scheduled"?"info":e.status==="Completed"?"success":"neutral"}>{e.status}</Pill></td><td>{e.status==="Draft"?<button className="btn btn-quiet small" onClick={()=>publishExam(e.id)}>Publish</button>:<button className="icon-btn" onClick={()=>notify("This examination is already published or closed.")}><MoreHorizontal size={17}/></button>}</td></tr>)}</tbody></table>{visible.length===0&&<div className="empty">No examinations found.</div>}</div></section><div className="two-helpers"><div className="helper"><Clock3 size={15}/> The server will enforce deadlines; browser countdowns are display-only.</div><div className="helper"><CheckCircle2 size={15}/> Objective questions are marked automatically; theory remains pending for manual marking.</div></div></>;
  }
  function Monitoring(){
    const active=candidates.filter(c=>c.status==="In progress");
    const activeIds=new Set(active.map(c=>c.id));const flagged=invigilationEvents.filter(e=>activeIds.has(e.attemptId)&&!e.reviewedAt&&["warning","critical"].includes(String(e.severity||"").toLowerCase()));
    const relative=(value:string)=>{if(!value)return "—";const seconds=Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/1000));return seconds<60?seconds+" sec ago":seconds<3600?Math.floor(seconds/60)+" min ago":Math.floor(seconds/3600)+" hr ago";};
    return <><Header/><div className="monitor-banner"><i><Activity size={18}/></i><div><b>Invigilator console</b><span>Live candidate attempts and invigilation events from the database.</span></div><em><span/> DATABASE VIEW</em></div>
      <div className="stats-grid"><Stat label="Candidates in session" value={String(active.length)} note="Active and reconnecting attempts" icon={Users}/><Stat label="Submitted" value={String(candidates.filter(c=>c.status==="Submitted").length)} note="Completed attempts" icon={CheckCircle2} tone="green"/><Stat label="Connection warnings" value={String(active.filter(c=>c.connection!=="Strong").length)} note="Based on recent activity" icon={WifiOff} tone="amber"/><Stat label="Unreviewed flags" value={String(flagged.length)} note="Invigilation events" icon={Flag} tone="rose"/></div>
      <section className="panel table-panel"><div className="panel-heading"><div><h2>Candidate activity</h2><p>Live attempts across all examinations</p></div><div className="inline-actions"><Pill tone="success">Live records</Pill><button className="btn btn-secondary" onClick={()=>window.location.reload()}><RefreshCw size={14}/>Refresh</button></div></div><div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Examination</th><th>Answered</th><th>Progress</th><th>Elapsed</th><th>Connection</th><th>Last autosave</th><th>Flags</th><th>Status</th><th/></tr></thead><tbody>{candidates.map(c=><tr key={c.id}><td><b>{c.name}</b><small>{c.reg}</small></td><td>{c.exam||"—"}</td><td><b>{c.answered}/{c.total}</b></td><td><div className="table-progress"><Progress value={c.progress}/><b>{c.progress}%</b></div></td><td className="tabular">{c.elapsed}</td><td><Connection value={c.connection}/></td><td>{c.saved}</td><td>{c.events||"—"}</td><td><Pill tone={c.status==="Reconnecting"?"warning":c.status==="Submitted"?"success":"info"}>{c.status}</Pill></td><td><button className="btn btn-quiet small" onClick={()=>{setCandidateFocus(c);setModal("candidate");}}>Inspect</button></td></tr>)}</tbody></table>{candidates.length===0&&<div className="empty"><MonitorCheck size={22}/><b>No candidate attempts found</b><span>Active sessions will appear when students start an examination.</span></div>}</div></section>
      <div className="monitor-grid"><section className="panel"><div className="panel-heading"><div><h2>Invigilation event stream</h2><p>Most recent recorded events</p></div></div><div className="event-list">{invigilationEvents.map((e:any)=><div className="event-row" key={e.id}><i className={e.severity==="critical"||e.severity==="warning"?"warn":"good"}><Flag size={15}/></i><div><b>{e.candidate} — {e.description||e.type}</b><small>{e.registrationNumber} · {e.type} · {e.severity}</small></div><time>{relative(e.occurredAt)}</time></div>)}{invigilationEvents.length===0&&<div className="empty">No invigilation events recorded.</div>}</div></section><section className="panel"><div className="panel-heading"><div><h2>Connection health</h2><p>Recent activity from current examination sessions</p></div><ShieldCheck size={18} className="green-text"/></div><div className="integrity"><b>{active.length?Math.round(active.filter(c=>c.connection==="Strong").length/active.length*100)+"%":"—"}</b><span>{active.length?"healthy connection rate":"No active sessions to assess"}</span></div><div className="integrity-row"><span>Stable connections</span><b>{active.filter(c=>c.connection==="Strong").length} / {active.length}</b></div><div className="integrity-row"><span>Unreviewed warnings</span><b className="amber-text">{flagged.length}</b></div><div className="integrity-row"><span>Active examination sessions</span><b>{active.length}</b></div></section></div>
      <div className="helper"><ShieldCheck size={15}/> Connection health is estimated from recent server activity. Browser focus events are review signals, not proof of misconduct.</div></>;
  }
  function Students(){
    const visible=students.filter(s=>(s.name+" "+s.id+" "+s.email).toLowerCase().includes(search.toLowerCase()));
    return <><Header/><div className="toolbar"><div className="search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search student name, ID or email"/></div><span className="toolbar-count">{visible.length} registered</span></div><section className="panel table-panel"><div className="panel-heading"><div><h2>Registered students</h2><p>Verified student accounts linked to HOTS Exam Desk.</p></div></div><div className="table-wrap"><table><thead><tr><th>Student</th><th>Student ID</th><th>Email address</th><th>Enrolled courses</th><th>Account status</th></tr></thead><tbody>{visible.map(s=><tr key={s.recordId||s.id}><td><b>{s.name}</b></td><td>{s.id||"—"}</td><td>{s.email}</td><td>{s.courses}</td><td><Pill tone={s.status==="Active"?"success":"warning"}>{s.status}</Pill></td></tr>)}</tbody></table></div>{visible.length===0&&<div className="empty"><Users size={24}/><b>{search?"No matching students":"No registered students yet"}</b><span>{search?"Try another name, student ID or email.":"Students will appear here after they create an account and verify their email address."}</span></div>}</section></>;
  }
  function Results(){
    const summary=results?.summary??{},rows=results?.rows??[],queue=results?.markingQueue??[];
    async function refreshResults(){const latest=await adminRequest<{data:any}>("/api/admin/results");setResults(latest.data);}
    async function markResponse(event:FormEvent<HTMLFormElement>,item:any){
      event.preventDefault();const d=new FormData(event.currentTarget),marks=Number(d.get("marks")),feedback=String(d.get("feedback")||"");
      if(!Number.isFinite(marks)||marks<0||marks>Number(item.marksAvailable)){notify("Enter a mark within the available range.");return;}
      try{await adminRequest("/api/admin/results",{method:"PATCH",body:JSON.stringify({action:"mark",attemptId:item.attemptId,questionId:item.questionId,marks,feedback})});await refreshResults();notify("Response marked and score recalculated.");}
      catch(error){notify(error instanceof Error?error.message:"Could not save the mark.");}
    }
    async function transition(attemptId:string,action:"approve"|"release"){
      try{await adminRequest("/api/admin/results",{method:"PATCH",body:JSON.stringify({action,attemptId})});await refreshResults();notify(action==="approve"?"Result approved.":"Result released.");}
      catch(error){notify(error instanceof Error?error.message:"Result update failed.");}
    }
    const exportRows=[["Candidate","Student ID","Examination","Course","Raw score","Final score","Pass mark","Percentage","Outcome","Status"],...rows.map((r:any)=>[r.candidate,r.studentId,r.examination,r.courseName||r.courseCode,r.rawScore??"",r.finalScore??"",r.passScore??"",r.percentage==null?"":Number(r.percentage).toFixed(1),r.passed===true?"Pass":r.passed===false?"Fail":"Pending",r.status])];
    const exportResults=()=>downloadCsv("hots-exam-results.csv",exportRows.map(row=>row.map((value:unknown)=>JSON.stringify(String(value??""))).join(",")).join("\n"));
    return <><Header/><div className="results-actions"><button className="btn btn-secondary" onClick={()=>window.print()}><FileText size={14}/>Print report</button><button className="btn btn-secondary" onClick={exportResults}><Download size={14}/>Download Excel-compatible CSV</button></div><div className="stats-grid">
      <Stat label="Awaiting theory marking" value={String(summary.awaitingMarking??0)} note="Submitted attempts requiring marking" icon={FileText} tone="amber"/>
      <Stat label="Ready for review" value={String(summary.readyForReview??0)} note="Marked attempts" icon={ClipboardCheck}/>
      <Stat label="Released results" value={String(summary.releasedResults??0)} note="Published to candidates" icon={CheckCircle2} tone="green"/>
      <Stat label="Average score" value={Number(summary.averagePercentage??0).toFixed(1)+"%"} note="Across reviewed results" icon={BarChart3} tone="violet"/>
    </div>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>Written answers to mark</h2><p>Mark essays and short answers before result approval.</p></div><span className="toolbar-count">{queue.length} awaiting</span></div>
      {queue.length===0?<div className="empty"><FileText size={22}/><b>Nothing to mark right now</b><span>Submitted essay and short-answer responses will appear here when they need a mark.</span></div>:<div className="event-list">{queue.map((item:any)=><article className="event-row" key={item.attemptId+"-"+item.questionId}><i className="warn"><FileText size={15}/></i><div className="marking-item"><b>{item.candidate} · {item.studentId}</b><small>{item.examination} · {item.courseCode} · {item.questionType.replaceAll("_"," ")}</small><p>{item.prompt}</p><div className="field-note">Response: {typeof item.response==="string"?item.response:JSON.stringify(item.response)}</div><form className="inline-actions" onSubmit={e=>markResponse(e,item)}><label>Marks (max {item.marksAvailable})<input name="marks" type="number" min="0" max={item.marksAvailable} step="0.25" required/></label><label>Feedback<input name="feedback" placeholder="Optional feedback"/></label><button className="btn btn-primary">Save mark</button></form></div></article>)}</div>}
    </section>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>Marking and approval queue</h2><p>Live result records from the examination database.</p></div><span className="toolbar-count">{rows.length} records</span></div><div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Examination</th><th>Marks earned</th><th>Final score</th><th>Percentage</th><th>Result status</th><th>Outcome</th><th>Next step</th></tr></thead><tbody>{rows.map((r:any)=><tr key={r.id}><td><b>{r.candidate}</b><small>{r.studentId}</small></td><td><b>{r.examination}</b><small>{r.courseName||r.courseCode}</small></td><td>{r.rawScore??"—"} / {r.totalScore??"—"}</td><td>{r.finalScore??"—"}</td><td>{r.percentage==null?"—":Number(r.percentage).toFixed(1)+"%"}</td><td><Pill tone={r.status==="released"?"success":r.status==="marked"?"info":"warning"}>{String(r.status||"").replaceAll("_"," ")}</Pill></td><td><Pill tone={r.passed===true?"success":r.passed===false?"danger":"neutral"}>{r.passed===true?"Pass":r.passed===false?"Fail":"Pending"}</Pill></td><td>{r.status==="marked"?<button className="btn btn-quiet small" onClick={()=>transition(r.id,"approve")}>Approve</button>:r.status==="approved"?<button className="btn btn-quiet small" onClick={()=>transition(r.id,"release")}>Release</button>:"—"}</td></tr>)}</tbody></table>{rows.length===0&&<div className="empty"><ClipboardCheck size={22}/><b>No submitted results yet</b><span>Results will appear here after candidates submit examinations.</span></div>}</div></section>
    </>;
  }
  async function saveSettings(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const d=new FormData(event.currentTarget);
    const next={adminDisplayName:String(d.get("adminDisplayName")||"").trim(),defaultQuestions:Number(d.get("defaultQuestions")),defaultTotal:Number(d.get("defaultTotal")),defaultPass:Number(d.get("defaultPass")),defaultDuration:Number(d.get("defaultDuration")),defaultAttempts:Number(d.get("defaultAttempts")),scoreMode:String(d.get("scoreMode")),randomise:d.get("randomise")==="on",shuffle:d.get("shuffle")==="on",backtracking:d.get("backtracking")==="on",showResultImmediately:d.get("showResultImmediately")==="on"};
    if(!next.adminDisplayName||next.defaultQuestions<1||next.defaultQuestions>500||next.defaultTotal<=0||next.defaultPass<0||next.defaultPass>next.defaultTotal){notify("Check the administrator name and examination defaults.");return;}
    setSettingsSaving(true);
    try{const saved=await adminRequest<{data:any}>("/api/admin/settings",{method:"PATCH",body:JSON.stringify(next)});setAdminSettings(saved.data);notify("Platform settings saved.");}
    catch(error){notify(error instanceof Error?error.message:"Settings could not be saved.");}
    finally{setSettingsSaving(false);}
  }
  function Settings(){
    return <><Header/><form className="panel settings-form" onSubmit={saveSettings}>
      <div className="panel-heading"><div><h2>Administrator profile</h2><p>Choose the name displayed in the HOTS administration workspace.</p></div><UserRoundCog size={20}/></div>
      <div className="form-grid settings-fields"><label className="wide">Display name<input name="adminDisplayName" defaultValue={adminSettings.adminDisplayName||"Super Admin"} maxLength={80} required/></label></div>
      <div className="panel-heading settings-subheading"><div><h2>Examination defaults</h2><p>These values prefill new examinations. You can still adjust each paper individually.</p></div><Target size={18}/></div>
      <div className="form-grid settings-fields">
        <label>Questions per examination<input name="defaultQuestions" type="number" min="1" max="500" defaultValue={adminSettings.defaultQuestions??60} required/></label>
        <label>Total score<input name="defaultTotal" type="number" min="1" step="0.25" defaultValue={adminSettings.defaultTotal??100} required/></label>
        <label>Pass mark<input name="defaultPass" type="number" min="0" step="0.25" defaultValue={adminSettings.defaultPass??40} required/></label>
        <label>Duration (minutes)<input name="defaultDuration" type="number" min="1" max="600" defaultValue={adminSettings.defaultDuration??60} required/></label>
        <label>Allowed attempts<select name="defaultAttempts" defaultValue={String(adminSettings.defaultAttempts??1)}><option value="1">1 attempt</option><option value="2">2 attempts</option><option value="3">3 attempts</option><option value="4">4 attempts</option><option value="5">5 attempts</option></select></label>
        <label>Score calculation<select name="scoreMode" defaultValue={adminSettings.scoreMode||"normalise"}><option value="normalise">Normalise to total score</option><option value="direct">Use question marks directly</option></select></label>
      </div>
      <div className="settings-toggles">
        <label className="toggle-row"><span><b>Randomise question order</b><small>Shuffle question order for each candidate.</small></span><input name="randomise" type="checkbox" defaultChecked={adminSettings.randomise!==false}/></label>
        <label className="toggle-row"><span><b>Shuffle answer options</b><small>Vary answer option order where supported.</small></span><input name="shuffle" type="checkbox" defaultChecked={adminSettings.shuffle!==false}/></label>
        <label className="toggle-row"><span><b>Allow students to revisit questions</b><small>Allow candidates to return to earlier questions.</small></span><input name="backtracking" type="checkbox" defaultChecked={adminSettings.backtracking!==false}/></label>
        <label className="toggle-row"><span><b>Show results immediately</b><small>Keep disabled when results should wait for admin review and release.</small></span><input name="showResultImmediately" type="checkbox" defaultChecked={adminSettings.showResultImmediately===true}/></label>
      </div>
      <div className="modal-actions settings-actions"><span>Changes are saved to the production database.</span><button className="btn btn-primary" disabled={settingsSaving}><Save size={15}/>{settingsSaving?"Saving…":"Save settings"}</button></div>
    </form></>;
  }

  const pageNode=page==="overview"?<Overview/>:page==="courses"?<Courses/>:page==="questions"?<Questions/>:page==="exams"?<Exams/>:page==="monitoring"?<Monitoring/>:page==="students"?<Students/>:page==="results"?<Results/>:<Settings/>;

  return <div className="app">
    <aside className={"sidebar "+(mobileOpen?"sidebar-open ":"")+(sidebarCollapsed?"sidebar-collapsed":"")}>
      <div className="brand"><div className="brand-mark"><img src="/hots-logo.jpg" alt="HOTS Exam Desk"/></div><div><b>HOTS Exam Desk</b><small>CBT ADMINISTRATION</small></div><button className="sidebar-close" onClick={()=>setMobileOpen(false)}><X size={18}/></button></div>
      <nav>{navigation.map(group=><div className="nav-group" key={group.title}><span className="nav-caption">{group.title}</span>{group.items.map(item=><button key={item.id} title={sidebarCollapsed?item.label:undefined} className={"nav-item "+(page===item.id?"active":"")} onClick={()=>go(item.id)}><item.icon size={17}/><span>{item.label}</span>{item.badge&&<em>{item.badge}</em>}</button>)}</div>)}</nav>
      <div className="admin-profile"><span>{String(adminSettings.adminDisplayName||"Super Admin").split(/\s+/).map((part:string)=>part[0]).join("").slice(0,2).toUpperCase()}</span><div><b>{adminSettings.adminDisplayName||"Super Admin"}</b><small>Super Admin</small></div><button className="profile-menu-trigger" aria-label="Administrator menu" onClick={()=>setProfileMenuOpen(v=>!v)}><MoreHorizontal size={18}/></button>{profileMenuOpen&&<div className="profile-menu"><button onClick={()=>{setProfileMenuOpen(false);go("settings");}}><UserRoundCog size={15}/>Edit profile</button><button onClick={async()=>{setProfileMenuOpen(false);await authClient.signOut();window.location.reload();}}><LogOut size={15}/>Sign out</button></div>}</div>
    </aside>
    {mobileOpen&&<button className="mobile-scrim" onClick={()=>setMobileOpen(false)} aria-label="Close menu"/>}
    <main className="main">
      <header className="topbar"><div className="top-left"><button className="mobile-menu" onClick={()=>setMobileOpen(true)} aria-label="Open navigation"><Menu size={19}/></button><button className="sidebar-toggle" onClick={()=>setSidebarCollapsed(v=>!v)} aria-label={sidebarCollapsed?"Expand sidebar":"Collapse sidebar"} title={sidebarCollapsed?"Expand sidebar":"Collapse sidebar"}>{sidebarCollapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button><div className="crumb">HOTS Exam Desk <ChevronRight size={13}/><b>{activeLabel}</b></div></div></header>
      <div className="content">{pageNode}</div>
    </main>
    {modal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null);}}><section className="modal" role="dialog" aria-modal="true"><div className="modal-title"><div><small>HOTS ADMINISTRATION</small><h2>{modal==="course"?"Create course":modal==="question"?"Add a question":modal==="exam"?"Build examination":"Candidate details"}</h2></div><button className="icon-btn" onClick={()=>setModal(null)}><X size={18}/></button></div>
      {modal==="course"&&<form onSubmit={saveCourse}><div className="form-grid"><label className="wide">Course title<input name="name" placeholder="Enter the course title" autoFocus required maxLength={180}/></label></div><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-primary"><Plus size={14}/>Create course</button></div></form>}
      {modal==="question"&&<form onSubmit={saveQuestion}><div className="form-grid"><label>Course<select name="course" required>{courses.map(c=><option key={c.id} value={c.code}>{c.name}</option>)}</select></label><label className="wide">Question type<select name="type" value={questionType} onChange={e=>setQuestionType(e.target.value)}><option>Multiple choice</option><option>Multiple select</option><option>True / false</option><option>Short answer</option><option>Essay</option></select></label><label className="wide">Question text<textarea name="prompt" rows={3} required placeholder="Enter the full question..."/></label>{(questionType==="Multiple choice"||questionType==="Multiple select")&&<><label>Option A<input name="optionA" required/></label><label>Option B<input name="optionB" required/></label><label>Option C<input name="optionC"/></label><label>Option D<input name="optionD"/></label><label className="wide">Correct answer key<input name="answer" placeholder={questionType==="Multiple select"?"e.g. A,C":"e.g. B"} required/><small>Answer keys are saved separately and must never be sent to student browsers.</small></label></>}{questionType==="True / false"&&<label className="wide">Correct answer<select name="answer"><option>True</option><option>False</option></select></label>}{questionType==="Short answer"&&<label className="wide">Accepted answer(s)<input name="answer" required/></label>}{questionType==="Essay"&&<div className="field-note wide"><FileText size={15}/> Essay responses will be held for manual marking.</div>}<label>Marks<input name="marks" type="number" min="0.25" step="0.25" defaultValue="2" required/></label><label>Difficulty<select name="difficulty"><option>Easy</option><option selected>Medium</option><option>Hard</option></select></label></div><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-primary"><Plus size={14}/>Save question</button></div></form>}
      {modal==="exam"&&<form onSubmit={saveExam}><div className="form-grid"><label className="wide">Examination title<input name="title" placeholder="e.g. First semester CBT examination" required/></label><label className="wide">Course<select name="course">{courses.map(c=><option key={c.id} value={c.code}>{c.name}</option>)}</select></label><label>Questions per attempt<input name="count" type="number" min="1" value={examQuestions} onChange={e=>setExamQuestions(e.target.value)} required/><small>Platform default: {adminSettings.defaultQuestions??60}</small></label><label>Total score / maximum mark<input name="total" type="number" min="1" max="100000" value={examMarks} onChange={e=>setExamMarks(e.target.value)} required/><small>Platform default: {adminSettings.defaultTotal??100}</small></label><label>Pass mark<input name="passScore" type="number" min="0" max={examMarks||adminSettings.defaultTotal||100} step="0.25" defaultValue={adminSettings.defaultPass??40} required/></label><label>Duration (minutes)<input name="duration" type="number" min="1" max="600" defaultValue={String(adminSettings.defaultDuration??60)} required/></label><label>Allowed attempts<select name="attempts" defaultValue={String(adminSettings.defaultAttempts??1)}><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5</option></select></label><label>Opening date and time<input name="opens" type="datetime-local" required/></label><label>Closing date and time<input name="closes" type="datetime-local" required/></label><label className="wide">Score calculation<select value={scoreMode} onChange={e=>setScoreMode(e.target.value)}><option value="normalise">Normalise raw marks to configured total</option><option value="direct">Use question marks directly</option></select><small>{scoreMode==="normalise"?"Example: raw score 45/60 becomes 75/100.":"Question marks must add up to the configured total before publication."}</small></label><div className="toggle-row wide"><div><b>Randomise question order</b><small>Present a different order per attempt.</small></div><button type="button" className={"toggle "+(randomise?"on":"")} onClick={()=>setRandomise(v=>!v)} aria-pressed={randomise}><i/></button></div><div className="toggle-row wide"><div><b>Shuffle answer options</b><small>Reduce predictable answer patterns.</small></div><button type="button" className={"toggle "+(shuffle?"on":"")} onClick={()=>setShuffle(v=>!v)} aria-pressed={shuffle}><i/></button></div></div><div className="exam-summary"><span><CheckCircle2 size={14}/> Configurable for this examination</span><b>{examQuestions||0} questions · {examMarks||0} total marks</b></div><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-primary"><Plus size={14}/>Save draft</button></div></form>}
      {modal==="candidate"&&candidateFocus&&<div className="candidate-details"><div className="candidate-heading"><span>{candidateFocus.name.split(" ").map(n=>n[0]).join("").slice(0,2)}</span><div><b>{candidateFocus.name}</b><small>{candidateFocus.reg}</small></div><Pill tone={candidateFocus.status==="Reconnecting"?"warning":"info"}>{candidateFocus.status}</Pill></div><div className="candidate-stats"><div><small>Progress</small><b>{candidateFocus.progress}%</b></div><div><small>Questions answered</small><b>{candidateFocus.answered}/{candidateFocus.total}</b></div><div><small>Time elapsed</small><b>{candidateFocus.elapsed}</b></div><div><small>Last autosave</small><b>{candidateFocus.saved}</b></div><div><small>Connection</small><b><Connection value={candidateFocus.connection}/></b></div><div><small>Flagged events</small><b>{candidateFocus.events}</b></div></div><div className="field-note"><AlertTriangle size={15}/> A production invigilator action must be authorised, written to an audit log and validated on the server.</div><div className="modal-actions"><button className="btn btn-secondary" onClick={()=>setModal(null)}>Close</button><button className="btn btn-primary" onClick={()=>{setModal(null);notify("Event review will use real attempt records after backend integration.");}}>Review events</button></div></div>}
    </section></div>}
    {toast&&<div className="toast"><CheckCircle2 size={15}/>{toast}</div>}
  </div>;
}
export default App;
