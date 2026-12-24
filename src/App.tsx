import { useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type ReactNode } from "react";
import { adminRequest } from "./api";
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Bell, BookOpen,
  CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, Clock3,
  FileQuestion, Filter, Flag, GraduationCap, LayoutDashboard, LockKeyhole,
  Menu, MoreHorizontal, Plus, Search, Settings2, ShieldCheck, Signal,
  Users, Wifi, WifiOff, X, BarChart3, ClipboardCheck, MonitorCheck,
  FileText, RefreshCw, Target, UserRound, CalendarClock, Download
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Page = "overview" | "courses" | "questions" | "exams" | "monitoring" | "students" | "results" | "settings";
type Course = { id: string; code: string; name: string; department: string; questions: number; students: number };
type Question = { id: string; course: string; topic: string; prompt: string; type: string; marks: number; difficulty: string };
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
  return new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(value);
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
        const [courseData,questionData,examData,studentData,monitorData,resultData]=await Promise.all([
          adminRequest<{data:any[]}>("/api/admin/courses"),
          adminRequest<{data:any[]}>("/api/admin/questions"),
          adminRequest<{data:any[]}>("/api/admin/exams"),
          adminRequest<{data:any[]}>("/api/admin/students"),
          adminRequest<{data:any[];events:any[]}>("/api/admin/monitoring"),
          adminRequest<{data:any}>("/api/admin/results")
        ]);
        if(!active)return;
        setCourses(courseData.data.map(c=>({id:c.id,code:c.code,name:c.name,department:c.department||"General",questions:Number(c.questions||0),students:Number(c.students||0)})));
        setQuestions(questionData.data.map(q=>({id:q.id,course:q.courseCode,topic:q.topic,prompt:q.prompt,type:({single_choice:"Multiple choice",multiple_select:"Multiple select",true_false:"True / false",short_answer:"Short answer",essay:"Essay"} as Record<string,string>)[q.questionType]||q.questionType,marks:Number(q.marks),difficulty:String(q.difficulty||"medium").replace(/^./,v=>v.toUpperCase())})));
        setExams(examData.data.map(e=>({id:e.id,title:e.title,course:e.course,opens:e.opens||"",closes:e.closes||"",duration:Number(e.duration||0),count:Number(e.count||0),total:Number(e.total||0),scoreMode:e.scoreMode,status:String(e.status||"draft").replace(/^./,v=>v.toUpperCase())})));
        setStudents(studentData.data.map(p=>({recordId:p.id,name:p.name,id:p.studentId,email:p.email,courses:Number(p.courses||0),status:String(p.status||"pending").replace(/^./,v=>v.toUpperCase())})));
        setCandidates(monitorData.data.map((p:any)=>({id:p.id,name:p.name,reg:p.registrationNumber,exam:p.exam+" · "+p.courseCode,answered:Number(p.answered||0),total:Number(p.total||0),progress:Number(p.progress||0),elapsed:new Date((Number(p.elapsedSeconds)||0)*1000).toISOString().slice(11,19),connection:p.connection,saved:p.lastSavedAt?new Date(p.lastSavedAt).toLocaleTimeString():"—",events:Number(p.flags||0),status:String(p.status||"").replace(/^./,v=>v.toUpperCase())})));
        setResults(resultData.data);setInvigilationEvents(monitorData.events||[]);
      }catch(error){if(active)setDataError(error instanceof Error?error.message:"Could not load examination records.");}
      finally{if(active)setDataLoading(false);}
    }
    load();
    return ()=>{active=false;};
  },[]);
  const [search,setSearch]=useState("");
  const [courseFilter,setCourseFilter]=useState("All courses");
  const [modal,setModal]=useState<"course"|"question"|"exam"|"student"|"candidate"|null>(null);
  const [candidateFocus,setCandidateFocus]=useState<Candidate|null>(null);
  const [questionType,setQuestionType]=useState("Multiple choice");
  const [examQuestions,setExamQuestions]=useState("60");
  const [examMarks,setExamMarks]=useState("100");
  const [scoreMode,setScoreMode]=useState("normalise");
  const [randomise,setRandomise]=useState(true);
  const [shuffle,setShuffle]=useState(true);
  const [toast,setToast]=useState("");
  const [mobileOpen,setMobileOpen]=useState(false);
  const questionFile=useRef<HTMLInputElement>(null);
  const studentFile=useRef<HTMLInputElement>(null);
  const activeLabel=navigation.flatMap(group=>group.items).find(item=>item.id===page)?.label??"Overview";
  const totalQuestions=useMemo(()=>courses.reduce((n,c)=>n+c.questions,0),[courses]);
  const notify=(message:string)=>{setToast(message);window.setTimeout(()=>setToast(""),3200);};
  const go=(next:Page)=>{setPage(next);setSearch("");setMobileOpen(false);};

  async function saveCourse(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const data=new FormData(event.currentTarget);
    const code=String(data.get("code")||"").trim().toUpperCase();
    if(!code || courses.some(c=>c.code===code)){notify("Enter a unique course code.");return;}
    try{
      const result=await adminRequest<{data:Course}>("/api/admin/courses",{method:"POST",body:JSON.stringify({code,name:String(data.get("name")||"").trim(),department:String(data.get("department")||"General")})});
      setCourses(current=>[...current,result.data]);setModal(null);notify("Course saved.");
    }catch(error){notify(error instanceof Error?error.message:"Course could not be saved.");}
  }
  async function saveQuestion(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const d=new FormData(event.currentTarget);
    const type=String(d.get("type")),marks=Number(d.get("marks")),prompt=String(d.get("prompt")||"").trim(),courseCode=String(d.get("course"));
    if(!prompt || !Number.isFinite(marks) || marks<=0){notify("Enter the question and valid marks.");return;}
    const options=["A","B","C","D"].map(key=>({key,text:String(d.get("option"+key)||"").trim()})).filter(o=>o.text);
    const payload:any={courseCode,topic:String(d.get("topic")||"General"),prompt,type,marks,difficulty:String(d.get("difficulty")||"Medium"),options};
    if(type==="Essay")payload.markingNotes=String(d.get("markingNotes")||"");
    else payload.answer=String(d.get("answer")||"").trim();
    try{
      await adminRequest("/api/admin/questions",{method:"POST",body:JSON.stringify(payload)});
      const refreshed=await adminRequest<{data:any[]}>("/api/admin/questions");
      setQuestions(refreshed.data.map(q=>({id:q.id,course:q.courseCode,topic:q.topic,prompt:q.prompt,type:({single_choice:"Multiple choice",multiple_select:"Multiple select",true_false:"True / false",short_answer:"Short answer",essay:"Essay"} as Record<string,string>)[q.questionType]||q.questionType,marks:Number(q.marks),difficulty:String(q.difficulty||"medium").replace(/^./,v=>v.toUpperCase())})));
      setCourses(current=>current.map(c=>c.code===courseCode?{...c,questions:c.questions+1}:c));
      setModal(null);notify("Question saved to the question bank.");
    }catch(error){notify(error instanceof Error?error.message:"Question could not be saved.");}
  }
  async function saveExam(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const d=new FormData(event.currentTarget);
    const count=Number(d.get("count")),total=Number(d.get("total")),duration=Number(d.get("duration"));
    const opens=String(d.get("opens")),closes=String(d.get("closes"));
    if(!count||count<1||count>500||!total||total<=0||!duration||duration<1||new Date(closes)<=new Date(opens)){notify("Check questions, total marks, duration and examination dates.");return;}
    try{
      const result=await adminRequest<{data:any}>("/api/admin/exams",{method:"POST",body:JSON.stringify({title:String(d.get("title")),courseCode:String(d.get("course")),count,total,duration,opens,closes,scoreMode,maxAttempts:Number(d.get("attempts")||1),randomise,shuffle})});
      const e=result.data;setExams(current=>[{id:e.id,title:e.title,course:e.course,opens:e.opens||"",closes:e.closes||"",duration:Number(e.duration),count:Number(e.count),total:Number(e.total),scoreMode:e.scoreMode,status:String(e.status).replace(/^./,v=>v.toUpperCase())},...current]);
      setModal(null);notify("Examination draft saved.");
    }catch(error){notify(error instanceof Error?error.message:"Examination could not be saved.");}
  }
  async function saveStudent(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const d=new FormData(event.currentTarget);
    const studentNumber=String(d.get("id")).trim(),email=String(d.get("email")).trim();
    if(students.some(s=>s.id===studentNumber || s.email===email)){notify("That student ID or email already exists.");return;}
    try{
      await adminRequest("/api/admin/students",{method:"POST",body:JSON.stringify({name:String(d.get("name")),studentNumber,email})});
      const refreshed=await adminRequest<{data:any[]}>("/api/admin/students");
      setStudents(refreshed.data.map(p=>({recordId:p.id,name:p.name,id:p.studentId,email:p.email,courses:Number(p.courses||0),status:String(p.status||"pending").replace(/^./,v=>v.toUpperCase())})));
      setModal(null);notify("Student record saved. Login access is a separate provisioning step.");
    }catch(error){notify(error instanceof Error?error.message:"Student record could not be saved.");}
  }
  async function importQuestions(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];if(!file)return;
    const rows=parseCsv(await file.text());if(rows.length<2){notify("No question rows found.");event.target.value="";return;}
    const headers=rows[0].map(v=>v.trim().toLowerCase());const at=(key:string)=>headers.indexOf(key);
    const required=["course_code","topic","question","type","correct_answer","marks"];
    const missing=required.filter(k=>at(k)<0);
    if(missing.length){notify("Missing columns: "+missing.join(", "));event.target.value="";return;}
    const additions:any[]=[];const errors:string[]=[];
    rows.slice(1).forEach((row,index)=>{
      const get=(key:string)=>String(row[at(key)]??"").trim();
      const courseCode=get("course_code").toUpperCase(),marks=Number(get("marks")),rawType=get("type").toLowerCase();
      const type=rawType==="true_false"?"True / false":rawType==="essay"?"Essay":rawType==="short_answer"?"Short answer":rawType==="multiple_select"?"Multiple select":"Multiple choice";
      const options=["A","B","C","D"].map(key=>({key,text:get("option_"+key.toLowerCase())})).filter(o=>o.text);
      if(!courses.some(c=>c.code.toUpperCase()===courseCode)||!get("question")||!get("correct_answer")||!Number.isFinite(marks)||marks<=0||(type==="Multiple choice"||type==="Multiple select")&&options.length<2){errors.push(String(index+2));return;}
      additions.push({courseCode,topic:get("topic")||"General",prompt:get("question"),type,marks,difficulty:get("difficulty")||"Medium",options,answer:get("correct_answer")});
    });
    try{
      if(additions.length)await adminRequest("/api/admin/questions",{method:"POST",body:JSON.stringify({questions:additions})});
      const refreshed=await adminRequest<{data:any[]}>("/api/admin/questions");
      setQuestions(refreshed.data.map(q=>({id:q.id,course:q.courseCode,topic:q.topic,prompt:q.prompt,type:({single_choice:"Multiple choice",multiple_select:"Multiple select",true_false:"True / false",short_answer:"Short answer",essay:"Essay"} as Record<string,string>)[q.questionType]||q.questionType,marks:Number(q.marks),difficulty:String(q.difficulty||"medium").replace(/^./,v=>v.toUpperCase())})));
      notify(additions.length+" question(s) saved; "+errors.length+" row(s) need correction.");
    }catch(error){notify(error instanceof Error?error.message:"Question import failed.");}
    event.target.value="";
  }
  async function importStudents(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];if(!file)return;
    const rows=parseCsv(await file.text());if(rows.length<2){notify("No student rows found.");event.target.value="";return;}
    const headers=rows[0].map(v=>v.trim().toLowerCase());const nameAt=headers.indexOf("name"),idAt=headers.indexOf("student_id"),emailAt=headers.indexOf("email");
    if(nameAt<0||idAt<0||emailAt<0){notify("Student CSV requires name, student_id and email.");event.target.value="";return;}
    const additions=rows.slice(1).filter(r=>r[nameAt]?.trim()&&r[idAt]?.trim()&&r[emailAt]?.trim()).map(r=>({name:r[nameAt].trim(),studentNumber:r[idAt].trim(),email:r[emailAt].trim()}));
    try{
      if(additions.length)await adminRequest("/api/admin/students",{method:"POST",body:JSON.stringify({students:additions})});
      const refreshed=await adminRequest<{data:any[]}>("/api/admin/students");
      setStudents(refreshed.data.map(p=>({recordId:p.id,name:p.name,id:p.studentId,email:p.email,courses:Number(p.courses||0),status:String(p.status||"pending").replace(/^./,v=>v.toUpperCase())})));
      notify(additions.length+" student record(s) saved.");
    }catch(error){notify(error instanceof Error?error.message:"Student import failed.");}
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
    const live=candidates.filter(c=>c.status!=="Submitted");
    return <>
      <Header action={()=>{setExamQuestions("60");setExamMarks("100");setModal("exam");}} actionLabel="Create examination"/>
      {dataLoading&&<div className="helper">Loading live examination records…</div>}{dataError&&<div className="preview-note"><AlertTriangle size={16}/><div><strong>Live data could not be loaded</strong><span>{dataError}</span></div></div>}
      <div className="stats-grid">
        <Stat label="Courses" value={String(courses.length)} note="Available in this workspace" icon={BookOpen}/>
        <Stat label="Questions in bank" value={totalQuestions.toLocaleString()} note="Reusable question records" icon={FileQuestion} tone="violet"/>
        <Stat label="Upcoming examinations" value={String(exams.filter(e=>["Draft","Scheduled","Published"].includes(e.status)).length)} note="Drafts, scheduled and published papers" icon={CalendarDays} tone="amber"/>
        <Stat label="Candidates in session" value={String(live.length)} note="Current active attempts" icon={Users} tone="green"/>
      </div>
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-heading"><div><h2>Live examination session</h2><p>Current examination activity across all courses</p></div><Pill tone="success">Database connected</Pill></div>
          <div className="session-metrics"><div><strong>{live.length}</strong><span>Active candidates</span></div><div><strong>{live.filter(c=>c.status==="In progress").length}</strong><span>In progress</span></div><div><strong>{candidates.filter(c=>c.status==="Submitted").length}</strong><span>Submitted</span></div><div><strong>{candidates.filter(c=>c.connection!=="Strong").length}</strong><span>Connection issues</span></div></div>
          <Progress value={live.length?Math.round(live.reduce((n,c)=>n+c.progress,0)/live.length):0}/><div className="session-foot"><span>Average completion <b>{live.length?Math.round(live.reduce((n,c)=>n+c.progress,0)/live.length):0}%</b></span><button className="link-button" onClick={()=>go("monitoring")}>Open invigilator view <ChevronRight size={14}/></button></div>
          <div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Progress</th><th>Connection</th><th>Status</th></tr></thead><tbody>{candidates.slice(0,4).map(c=><tr key={c.id}><td><b>{c.name}</b><small>{c.reg}</small></td><td><div className="table-progress"><Progress value={c.progress}/><b>{c.progress}%</b></div></td><td><Connection value={c.connection}/></td><td><Pill tone={c.status==="Reconnecting"?"warning":"success"}>{c.status}</Pill></td></tr>)}</tbody></table></div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><h2>Upcoming examinations</h2><p>Next on your schedule</p></div><button className="icon-btn" onClick={()=>go("exams")}><MoreHorizontal size={18}/></button></div>
          <div className="upcoming-list">{exams.filter(e=>e.status!=="Completed").slice(0,3).map(e=><div className="upcoming" key={e.id}><div className="date-box"><b>{new Date(e.opens).getDate().toString().padStart(2,"0")}</b><small>{new Intl.DateTimeFormat("en",{month:"short"}).format(new Date(e.opens)).toUpperCase()}</small></div><div><b>{e.title}</b><span>{e.course} · {e.duration} min · {e.count} questions</span><small>{formatDate(e.opens)}</small></div><Pill tone={e.status==="Scheduled"?"info":"neutral"}>{e.status}</Pill></div>)}</div>
          <button className="btn btn-secondary full" onClick={()=>go("exams")}>Manage examinations <ChevronRight size={14}/></button>
        </section>
      </div>
      <div className="lower-grid">
        <section className="panel"><div className="panel-heading"><div><h2>Course question banks</h2><p>Question volume by course from Neon</p></div><button className="link-button" onClick={()=>go("courses")}>All courses <ChevronRight size={14}/></button></div><div className="bank-bars">{courses.slice(0,6).map(c=><div className="bank-row" key={c.id}><div><b>{c.code}</b><span>{c.name}</span></div><Progress value={c.questions/220*100}/><strong>{c.questions}</strong></div>)}</div></section>
        <section className="panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Common administration tasks</p></div></div><div className="quick-actions"><button onClick={()=>setModal("question")}><i className="qa purple"><Plus size={16}/></i><span><b>Add question</b><small>Write a question manually</small></span><ChevronRight size={15}/></button><button onClick={()=>{setExamQuestions("60");setExamMarks("100");setModal("exam");}}><i className="qa blue"><ClipboardCheck size={16}/></i><span><b>Build an examination</b><small>Set questions, time and marks</small></span><ChevronRight size={15}/></button><button onClick={()=>setModal("student")}><i className="qa green"><UserRound size={16}/></i><span><b>Add a student</b><small>Create a candidate record</small></span><ChevronRight size={15}/></button></div></section>
      </div>
    </>;
  }
  function Courses(){
    const visible=courses.filter(c=>(c.code+" "+c.name+" "+c.department).toLowerCase().includes(search.toLowerCase()));
    return <><Header action={()=>setModal("course")} actionLabel="Add course"/><div className="toolbar"><div className="search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search courses by name or code"/></div><span className="toolbar-count">{visible.length} courses</span></div><div className="course-grid">{visible.map(c=><article className="course-card" key={c.id}><div className="course-card-head"><span>{c.code}</span><button className="icon-btn"><MoreHorizontal size={17}/></button></div><h3>{c.name}</h3><p>{c.department}</p><div className="course-stats"><div><FileQuestion size={15}/><b>{c.questions}</b><small>Questions</small></div><div><Users size={15}/><b>{c.students}</b><small>Students</small></div></div><div className="course-foot"><Pill tone="success">Active</Pill><button className="link-button" onClick={()=>{setCourseFilter(c.code);go("questions");}}>Open question bank <ChevronRight size={13}/></button></div></article>)}</div></>;
  }
  function Questions(){
    const visible=questions.filter(q=>(courseFilter==="All courses"||q.course===courseFilter)&&(q.prompt+" "+q.topic+" "+q.course).toLowerCase().includes(search.toLowerCase()));
    return <><Header action={()=>setModal("question")} actionLabel="Add question"/><div className="toolbar"><div className="search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search question text or topic"/></div><label className="filter"><Filter size={14}/><select value={courseFilter} onChange={e=>setCourseFilter(e.target.value)}><option>All courses</option>{courses.map(c=><option key={c.id}>{c.code}</option>)}</select><ChevronDown size={13}/></label><button className="btn btn-secondary" onClick={()=>downloadCsv("hots-question-bank-template.csv","course_code,topic,question,type,option_a,option_b,option_c,option_d,correct_answer,marks,difficulty\nCSC 201,Computer architecture,Which component executes instructions?,single_choice,CPU,Monitor,Keyboard,Mouse,A,2,Medium\n")}><Download size={14}/> CSV template</button><button className="btn btn-secondary" onClick={()=>questionFile.current?.click()}><ArrowUpFromLine size={14}/> Import CSV</button><input ref={questionFile} className="hidden" type="file" accept=".csv,text/csv" onChange={importQuestions}/></div><section className="panel table-panel"><div className="panel-heading"><div><h2>Question library</h2><p>{visible.length} visible in this preview · answer keys are not shown in this list</p></div><button className="link-button" onClick={()=>{setSearch("");setCourseFilter("All courses");}}>Clear filters</button></div><div className="table-wrap"><table><thead><tr><th>Question</th><th>Course / topic</th><th>Type</th><th>Marks</th><th>Difficulty</th></tr></thead><tbody>{visible.map(q=><tr key={q.id}><td className="question-cell"><b>{q.prompt}</b><small>{q.id}</small></td><td><b>{q.course}</b><small>{q.topic}</small></td><td>{q.type}</td><td><b>{q.marks}</b></td><td><span className={"difficulty "+q.difficulty.toLowerCase()}>{q.difficulty}</span></td></tr>)}</tbody></table>{visible.length===0&&<div className="empty"><FileQuestion size={23}/><b>No questions found</b><span>Try a different course or search.</span></div>}</div></section><div className="helper"><ShieldCheck size={15}/> Correct answers will be stored separately and never included in student question payloads.</div></>;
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
    return <><Header action={()=>{setExamQuestions("60");setExamMarks("100");setModal("exam");}} actionLabel="Create examination"/><div className="default-banner"><Target size={18}/><div><b>Default examination format</b><span>60 questions · Final score out of 100 · Both values editable for every examination</span></div><button className="link-button" onClick={()=>go("settings")}>View defaults <ChevronRight size={13}/></button></div><div className="toolbar"><div className="search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search examinations"/></div><span className="toolbar-count">{visible.length} examinations</span></div><section className="panel table-panel"><div className="panel-heading"><div><h2>Examination schedule</h2><p>Draft, scheduled, live and completed papers</p></div></div><div className="table-wrap"><table><thead><tr><th>Examination</th><th>Course</th><th>Opens</th><th>Duration</th><th>Paper setup</th><th>Status</th><th/></tr></thead><tbody>{visible.map(e=><tr key={e.id}><td><b>{e.title}</b><small>{e.id}</small></td><td>{e.course}</td><td>{formatDate(e.opens)}</td><td>{e.duration} min</td><td><b>{e.count} questions</b><small>{e.total} total marks</small></td><td><Pill tone={e.status==="Scheduled"?"info":e.status==="Completed"?"success":"neutral"}>{e.status}</Pill></td><td>{e.status==="Draft"?<button className="btn btn-quiet small" onClick={()=>publishExam(e.id)}>Publish</button>:<button className="icon-btn" onClick={()=>notify("This examination is already published or closed.")}><MoreHorizontal size={17}/></button>}</td></tr>)}</tbody></table>{visible.length===0&&<div className="empty">No examinations found.</div>}</div></section><div className="two-helpers"><div className="helper"><Clock3 size={15}/> The server will enforce deadlines; browser countdowns are display-only.</div><div className="helper"><CheckCircle2 size={15}/> Objective questions are marked automatically; theory remains pending for manual marking.</div></div></>;
  }
  function Monitoring(){
    const active=candidates.filter(c=>c.status==="In progress"||c.status==="Reconnecting");
    const flagged=invigilationEvents.filter(e=>!e.reviewedAt);
    const relative=(value:string)=>{if(!value)return "—";const seconds=Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/1000));return seconds<60?seconds+" sec ago":seconds<3600?Math.floor(seconds/60)+" min ago":Math.floor(seconds/3600)+" hr ago";};
    return <><Header/><div className="monitor-banner"><i><Activity size={18}/></i><div><b>Invigilator console</b><span>Live candidate attempts and invigilation events from the database.</span></div><em><span/> DATABASE VIEW</em></div>
      <div className="stats-grid"><Stat label="Candidates in session" value={String(active.length)} note="Active and reconnecting attempts" icon={Users}/><Stat label="Submitted" value={String(candidates.filter(c=>c.status==="Submitted").length)} note="Completed attempts" icon={CheckCircle2} tone="green"/><Stat label="Connection warnings" value={String(candidates.filter(c=>c.connection!=="Strong").length)} note="Based on recent activity" icon={WifiOff} tone="amber"/><Stat label="Unreviewed flags" value={String(flagged.length)} note="Invigilation events" icon={Flag} tone="rose"/></div>
      <section className="panel table-panel"><div className="panel-heading"><div><h2>Candidate activity</h2><p>Live attempts across all examinations</p></div><div className="inline-actions"><Pill tone="success">Live records</Pill><button className="btn btn-secondary" onClick={()=>window.location.reload()}><RefreshCw size={14}/>Refresh</button></div></div><div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Examination</th><th>Answered</th><th>Progress</th><th>Elapsed</th><th>Connection</th><th>Last autosave</th><th>Flags</th><th>Status</th><th/></tr></thead><tbody>{candidates.map(c=><tr key={c.id}><td><b>{c.name}</b><small>{c.reg}</small></td><td>{c.exam||"—"}</td><td><b>{c.answered}/{c.total}</b></td><td><div className="table-progress"><Progress value={c.progress}/><b>{c.progress}%</b></div></td><td className="tabular">{c.elapsed}</td><td><Connection value={c.connection}/></td><td>{c.saved}</td><td>{c.events||"—"}</td><td><Pill tone={c.status==="Reconnecting"?"warning":c.status==="Submitted"?"success":"info"}>{c.status}</Pill></td><td><button className="btn btn-quiet small" onClick={()=>{setCandidateFocus(c);setModal("candidate");}}>Inspect</button></td></tr>)}</tbody></table>{candidates.length===0&&<div className="empty"><MonitorCheck size={22}/><b>No candidate attempts found</b><span>Active sessions will appear when students start an examination.</span></div>}</div></section>
      <div className="monitor-grid"><section className="panel"><div className="panel-heading"><div><h2>Invigilation event stream</h2><p>Most recent recorded events</p></div></div><div className="event-list">{invigilationEvents.map((e:any)=><div className="event-row" key={e.id}><i className={e.severity==="critical"||e.severity==="warning"?"warn":"good"}><Flag size={15}/></i><div><b>{e.candidate} — {e.description||e.type}</b><small>{e.registrationNumber} · {e.type} · {e.severity}</small></div><time>{relative(e.occurredAt)}</time></div>)}{invigilationEvents.length===0&&<div className="empty">No invigilation events recorded.</div>}</div></section><section className="panel"><div className="panel-heading"><div><h2>Session integrity</h2><p>Calculated from active attempt records</p></div><ShieldCheck size={18} className="green-text"/></div><div className="integrity"><b>{candidates.length?Math.round(candidates.filter(c=>c.connection==="Strong").length/candidates.length*100):100}%</b><span>healthy connection rate</span></div><div className="integrity-row"><span>Stable connections</span><b>{candidates.filter(c=>c.connection==="Strong").length} / {candidates.length}</b></div><div className="integrity-row"><span>Unreviewed warnings</span><b className="amber-text">{flagged.length}</b></div><div className="integrity-row"><span>Answer autosave</span><b>Server recorded</b></div></section></div>
      <div className="helper"><ShieldCheck size={15}/> Connection health is inferred from recent server activity. Browser focus events are signals for review, not proof of misconduct.</div></>;
  }
  function Students(){
    const visible=students.filter(s=>(s.name+" "+s.id+" "+s.email).toLowerCase().includes(search.toLowerCase()));
    async function changeStudentStatus(student:Student){
      const next=student.status==="Active"?"suspended":"active";
      if(!student.recordId){notify("Student record ID is missing. Refresh the page.");return;}
      try{
        await adminRequest("/api/admin/students",{method:"PATCH",body:JSON.stringify({id:student.recordId,status:next})});
        setStudents(current=>current.map(s=>s.recordId===student.recordId?{...s,status:next==="active"?"Active":"Suspended"}:s));
        notify(next==="active"?"Student record activated.":"Student record suspended.");
      }catch(error){notify(error instanceof Error?error.message:"Student status could not be changed.");}
    }
    return <><Header action={()=>setModal("student")} actionLabel="Add student"/><div className="toolbar"><div className="search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, student ID or email"/></div><span className="toolbar-count">{visible.length} records</span><button className="btn btn-secondary" onClick={()=>downloadCsv("hots-student-template.csv","name,student_id,email\nAda Nwosu,HOTS/26/0201,ada@example.com\n")}><Download size={14}/> CSV template</button><button className="btn btn-secondary" onClick={()=>studentFile.current?.click()}><ArrowUpFromLine size={14}/> Import CSV</button><input ref={studentFile} className="hidden" type="file" accept=".csv,text/csv" onChange={importStudents}/></div><section className="panel table-panel"><div className="panel-heading"><div><h2>Student records</h2><p>Students use individual accounts to access assigned examinations only.</p></div></div><div className="table-wrap"><table><thead><tr><th>Student</th><th>Student ID</th><th>Email</th><th>Enrolled courses</th><th>Account status</th><th/></tr></thead><tbody>{visible.map(s=><tr key={s.id}><td><b>{s.name}</b></td><td>{s.id}</td><td>{s.email}</td><td>{s.courses}</td><td><Pill tone={s.status==="Active"?"success":"warning"}>{s.status}</Pill></td><td><button className="btn btn-quiet small" disabled={!s.recordId||s.status==="Suspended"} onClick={()=>changeStudentStatus(s)}>{s.status==="Active"?"Suspend":"Activate"}</button></td></tr>)}</tbody></table></div></section><div className="helper"><LockKeyhole size={15}/> The admin dashboard is the only management dashboard. Student sign-in will open an assigned exam or exam-access screen, not another dashboard.</div></>;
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
    return <><Header/><div className="stats-grid">
      <Stat label="Awaiting theory marking" value={String(summary.awaitingMarking??0)} note="Submitted attempts requiring marking" icon={FileText} tone="amber"/>
      <Stat label="Ready for review" value={String(summary.readyForReview??0)} note="Marked attempts" icon={ClipboardCheck}/>
      <Stat label="Released results" value={String(summary.releasedResults??0)} note="Published to candidates" icon={CheckCircle2} tone="green"/>
      <Stat label="Average score" value={Number(summary.averagePercentage??0).toFixed(1)+"%"} note="Across reviewed results" icon={BarChart3} tone="violet"/>
    </div>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>Written response marking</h2><p>Mark essays and short answers before result approval.</p></div><span className="toolbar-count">{queue.length} awaiting</span></div>
      {queue.length===0?<div className="empty"><FileText size={22}/><b>No written responses awaiting marking</b><span>Submitted theory answers will appear here.</span></div>:<div className="event-list">{queue.map((item:any)=><article className="event-row" key={item.attemptId+"-"+item.questionId}><i className="warn"><FileText size={15}/></i><div className="marking-item"><b>{item.candidate} · {item.studentId}</b><small>{item.examination} · {item.courseCode} · {item.questionType.replaceAll("_"," ")}</small><p>{item.prompt}</p><div className="field-note">Response: {typeof item.response==="string"?item.response:JSON.stringify(item.response)}</div><form className="inline-actions" onSubmit={e=>markResponse(e,item)}><label>Marks (max {item.marksAvailable})<input name="marks" type="number" min="0" max={item.marksAvailable} step="0.25" required/></label><label>Feedback<input name="feedback" placeholder="Optional feedback"/></label><button className="btn btn-primary">Save mark</button></form></div></article>)}</div>}
    </section>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>Marking and approval queue</h2><p>Live result records from the examination database.</p></div><span className="toolbar-count">{rows.length} records</span></div><div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Examination</th><th>Objective / raw score</th><th>Final score</th><th>Percentage</th><th>Workflow</th><th>Action</th></tr></thead><tbody>{rows.map((r:any)=><tr key={r.id}><td><b>{r.candidate}</b><small>{r.studentId}</small></td><td><b>{r.examination}</b><small>{r.courseCode}</small></td><td>{r.rawScore??"—"} / {r.totalScore??"—"}</td><td>{r.finalScore??"—"}</td><td>{r.percentage==null?"—":Number(r.percentage).toFixed(1)+"%"}</td><td><Pill tone={r.status==="released"?"success":r.status==="marked"?"info":"warning"}>{String(r.status||"").replaceAll("_"," ")}</Pill></td><td>{r.status==="marked"?<button className="btn btn-quiet small" onClick={()=>transition(r.id,"approve")}>Approve</button>:r.status==="approved"?<button className="btn btn-quiet small" onClick={()=>transition(r.id,"release")}>Release</button>:"—"}</td></tr>)}</tbody></table>{rows.length===0&&<div className="empty"><ClipboardCheck size={22}/><b>No submitted results yet</b><span>Results will appear here after candidates submit examinations.</span></div>}</div></section>
    <div className="helper"><CheckCircle2 size={15}/> Written marks are validated against each question's maximum. Approval and release are separate audited actions.</div></>;
  }
  function Settings(){
    return <><Header/><div className="settings-grid"><section className="panel"><div className="panel-heading"><div><h2>Examination defaults</h2><p>Prefill new exam forms. Each examination remains editable.</p></div><Target size={18}/></div><div className="setting-row"><div><b>Questions per examination</b><small>Initial value for new exams</small></div><strong>60 questions</strong></div><div className="setting-row"><div><b>Total score</b><small>Final result is expressed against this value</small></div><strong>100 marks</strong></div><div className="setting-row"><div><b>Score calculation</b><small>Scale raw awarded marks to configured total</small></div><strong>Normalised</strong></div><div className="setting-row"><div><b>Attempts</b><small>Can be overridden per exam</small></div><strong>1 attempt</strong></div></section><section className="panel"><div className="panel-heading"><div><h2>Platform configuration</h2><p>HOTS CBT administration</p></div><ShieldCheck size={18}/></div><div className="setting-row"><div><b>Dashboard model</b><small>Single admin dashboard with integrated monitoring</small></div><Pill tone="success">Configured</Pill></div><div className="setting-row"><div><b>Student access</b><small>Individual accounts, assigned examination access</small></div><Pill tone="warning">In development</Pill></div><div className="setting-row"><div><b>Database</b><small>Neon Postgres · cbt-development branch</small></div><Pill tone="success">Branch ready</Pill></div><div className="setting-row"><div><b>Authentication</b><small>Neon Managed Better Auth provisioned</small></div><Pill tone="warning">App integration pending</Pill></div></section></div><div className="helper"><Settings2 size={15}/> Initial defaults do not lock every examination to 60 questions or 100 marks.</div></>;
  }

  const pageNode=page==="overview"?<Overview/>:page==="courses"?<Courses/>:page==="questions"?<Questions/>:page==="exams"?<Exams/>:page==="monitoring"?<Monitoring/>:page==="students"?<Students/>:page==="results"?<Results/>:<Settings/>;

  return <div className="app">
    <aside className={"sidebar "+(mobileOpen?"sidebar-open":"")}>
      <div className="brand"><div className="brand-mark">H</div><div><b>HOTS Exam Desk</b><small>CBT ADMINISTRATION</small></div><button className="sidebar-close" onClick={()=>setMobileOpen(false)}><X size={18}/></button></div>
      <div className="workspace"><span>H</span><div><b>HOTS Workspace</b><small>Administration</small></div><ChevronDown size={14}/></div>
      <nav>{navigation.map(group=><div className="nav-group" key={group.title}><span className="nav-caption">{group.title}</span>{group.items.map(item=><button key={item.id} className={"nav-item "+(page===item.id?"active":"")} onClick={()=>go(item.id)}><item.icon size={17}/><span>{item.label}</span>{item.badge&&<em>{item.badge}</em>}</button>)}</div>)}</nav>
      <div className="sidebar-security"><ShieldCheck size={18}/><div><b>Exam integrity</b><small>Protected answer keys<br/>Server-controlled timing</small></div></div>
      <div className="admin-profile"><span>AD</span><div><b>Platform Admin</b><small>Administrator</small></div><MoreHorizontal size={17}/></div>
    </aside>
    {mobileOpen&&<button className="mobile-scrim" onClick={()=>setMobileOpen(false)} aria-label="Close menu"/>}
    <main className="main">
      <header className="topbar"><div className="top-left"><button className="mobile-menu" onClick={()=>setMobileOpen(true)}><Menu size={19}/></button><div className="crumb">HOTS Exam Desk <ChevronRight size={13}/><b>{activeLabel}</b></div></div><div className="top-right"><span className="environment"><i/> PREVIEW ENVIRONMENT</span><button className="icon-btn notification" onClick={()=>notify("No new notifications in this preview.")}><Bell size={17}/><i/></button><div className="top-admin"><span>AD</span><div><b>Admin</b><small>Workspace owner</small></div><ChevronDown size={13}/></div></div></header>
      <div className="content">{pageNode}<footer><span>HOTS Exam Desk <b>·</b> Administration workspace</span><span>Development preview <b>·</b> Not for live examinations</span></footer></div>
    </main>
    {modal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null);}}><section className="modal" role="dialog" aria-modal="true"><div className="modal-title"><div><small>HOTS ADMINISTRATION</small><h2>{modal==="course"?"Create course":modal==="question"?"Add a question":modal==="exam"?"Build examination":modal==="student"?"Add student record":"Candidate details"}</h2></div><button className="icon-btn" onClick={()=>setModal(null)}><X size={18}/></button></div>
      {modal==="course"&&<form onSubmit={saveCourse}><div className="form-grid"><label>Course code<input name="code" placeholder="e.g. CSC 201" required/></label><label>Course name<input name="name" placeholder="Course title" required/></label><label className="wide">Department<select name="department"><option>Computing</option><option>Sciences</option><option>General Studies</option><option>Engineering</option><option>Business</option><option>Other</option></select></label></div><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-primary"><Plus size={14}/>Create course</button></div></form>}
      {modal==="question"&&<form onSubmit={saveQuestion}><div className="form-grid"><label>Course<select name="course" required>{courses.map(c=><option key={c.id}>{c.code}</option>)}</select></label><label>Topic<input name="topic" placeholder="e.g. Computer architecture" required/></label><label className="wide">Question type<select name="type" value={questionType} onChange={e=>setQuestionType(e.target.value)}><option>Multiple choice</option><option>Multiple select</option><option>True / false</option><option>Short answer</option><option>Essay</option></select></label><label className="wide">Question text<textarea name="prompt" rows={3} required placeholder="Enter the full question..."/></label>{(questionType==="Multiple choice"||questionType==="Multiple select")&&<><label>Option A<input name="optionA" required/></label><label>Option B<input name="optionB" required/></label><label>Option C<input name="optionC"/></label><label>Option D<input name="optionD"/></label><label className="wide">Correct answer key<input name="answer" placeholder={questionType==="Multiple select"?"e.g. A,C":"e.g. B"} required/><small>Answer keys are saved separately and must never be sent to student browsers.</small></label></>}{questionType==="True / false"&&<label className="wide">Correct answer<select name="answer"><option>True</option><option>False</option></select></label>}{questionType==="Short answer"&&<label className="wide">Accepted answer(s)<input name="answer" required/></label>}{questionType==="Essay"&&<div className="field-note wide"><FileText size={15}/> Essay responses will be held for manual marking.</div>}<label>Marks<input name="marks" type="number" min="0.25" step="0.25" defaultValue="2" required/></label><label>Difficulty<select name="difficulty"><option>Easy</option><option selected>Medium</option><option>Hard</option></select></label></div><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-primary"><Plus size={14}/>Save question</button></div></form>}
      {modal==="exam"&&<form onSubmit={saveExam}><div className="form-grid"><label className="wide">Examination title<input name="title" placeholder="e.g. First semester CBT examination" required/></label><label className="wide">Course<select name="course">{courses.map(c=><option key={c.id}>{c.code}</option>)}</select></label><label>Questions per attempt<input name="count" type="number" min="1" max="500" value={examQuestions} onChange={e=>setExamQuestions(e.target.value)} required/><small>Default: 60 · Editable</small></label><label>Total score / maximum mark<input name="total" type="number" min="1" max="1000" value={examMarks} onChange={e=>setExamMarks(e.target.value)} required/><small>Default: 100 · Editable</small></label><label>Duration (minutes)<input name="duration" type="number" min="1" max="600" defaultValue="60" required/></label><label>Allowed attempts<select name="attempts"><option>1</option><option>2</option><option>3</option></select></label><label>Opening date and time<input name="opens" type="datetime-local" required/></label><label>Closing date and time<input name="closes" type="datetime-local" required/></label><label className="wide">Score calculation<select value={scoreMode} onChange={e=>setScoreMode(e.target.value)}><option value="normalise">Normalise raw marks to configured total</option><option value="direct">Use question marks directly</option></select><small>{scoreMode==="normalise"?"Example: raw score 45/60 becomes 75/100.":"Question marks must add up to the configured total before publication."}</small></label><div className="toggle-row wide"><div><b>Randomise question order</b><small>Present a different order per attempt.</small></div><button type="button" className={"toggle "+(randomise?"on":"")} onClick={()=>setRandomise(v=>!v)} aria-pressed={randomise}><i/></button></div><div className="toggle-row wide"><div><b>Shuffle answer options</b><small>Reduce predictable answer patterns.</small></div><button type="button" className={"toggle "+(shuffle?"on":"")} onClick={()=>setShuffle(v=>!v)} aria-pressed={shuffle}><i/></button></div></div><div className="exam-summary"><span><CheckCircle2 size={14}/> Configurable for this examination</span><b>{examQuestions||0} questions · {examMarks||0} total marks</b></div><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-primary"><Plus size={14}/>Save draft</button></div></form>}
      {modal==="student"&&<form onSubmit={saveStudent}><div className="form-grid"><label>Full name<input name="name" required placeholder="Student's full name"/></label><label>Student ID<input name="id" required placeholder="HOTS/26/0201"/></label><label className="wide">Email address<input name="email" type="email" required placeholder="student@example.com"/></label><div className="field-note wide"><LockKeyhole size={15}/> A student record is not a login account. Account creation will be handled through the authenticated admin workflow.</div></div><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-primary"><Plus size={14}/>Add student</button></div></form>}
      {modal==="candidate"&&candidateFocus&&<div className="candidate-details"><div className="candidate-heading"><span>{candidateFocus.name.split(" ").map(n=>n[0]).join("").slice(0,2)}</span><div><b>{candidateFocus.name}</b><small>{candidateFocus.reg}</small></div><Pill tone={candidateFocus.status==="Reconnecting"?"warning":"info"}>{candidateFocus.status}</Pill></div><div className="candidate-stats"><div><small>Progress</small><b>{candidateFocus.progress}%</b></div><div><small>Questions answered</small><b>{candidateFocus.answered}/{candidateFocus.total}</b></div><div><small>Time elapsed</small><b>{candidateFocus.elapsed}</b></div><div><small>Last autosave</small><b>{candidateFocus.saved}</b></div><div><small>Connection</small><b><Connection value={candidateFocus.connection}/></b></div><div><small>Flagged events</small><b>{candidateFocus.events}</b></div></div><div className="field-note"><AlertTriangle size={15}/> A production invigilator action must be authorised, written to an audit log and validated on the server.</div><div className="modal-actions"><button className="btn btn-secondary" onClick={()=>setModal(null)}>Close</button><button className="btn btn-primary" onClick={()=>{setModal(null);notify("Event review will use real attempt records after backend integration.");}}>Review events</button></div></div>}
    </section></div>}
    {toast&&<div className="toast"><CheckCircle2 size={15}/>{toast}</div>}
  </div>;
}
export default App;
