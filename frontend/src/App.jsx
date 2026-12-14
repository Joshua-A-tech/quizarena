import { useEffect, useState } from 'react'
import { Link, Routes, Route, useNavigate, useParams } from 'react-router-dom'
import { Trophy, Building2, ShieldCheck, Users, Zap, LogIn, LogOut, PlusCircle, Play, Radio } from 'lucide-react'
import api from './api'

const inputClass = 'w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none focus:border-amber-400'
const buttonClass = 'rounded-xl bg-amber-400 px-4 py-2.5 font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50'
const secondaryButtonClass = 'rounded-xl border border-slate-700 px-4 py-2.5 font-semibold text-slate-200'

function errorText(error, fallback) {
  return error.response?.data?.detail || fallback
}

function Shell({ children }) {
  const navigate = useNavigate()
  const token = localStorage.getItem('qa_token')
  const role = localStorage.getItem('qa_role')
  const logout = () => {
    localStorage.removeItem('qa_token')
    localStorage.removeItem('qa_role')
    localStorage.removeItem('qa_org_id')
    navigate('/')
  }
  return <div className="min-h-screen bg-slate-950 text-slate-100">
    <header className="border-b border-slate-800 bg-slate-900/80">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link to="/" className="flex items-center gap-2 text-xl font-black"><Trophy className="text-amber-400"/> QuizArena</Link>
        <nav className="flex items-center gap-4 text-sm text-slate-300">
          <Link to="/join">Join arena</Link>
          <Link to="/register">Create organization</Link>
          {token ? <>
            {role === 'platform' ? <Link to="/platform">Platform</Link> : <Link to="/workspace">Workspace</Link>}
            <button onClick={logout} className="flex items-center gap-1"><LogOut size={15}/> Logout</button>
          </> : <>
            <Link to="/login">Organization login</Link>
            <Link to="/platform-login">Platform login</Link>
          </>}
        </nav>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
  </div>
}

function PageTitle({ title, subtitle, action }) {
  return <div className="mb-6 flex items-end justify-between gap-4">
    <div><h1 className="text-3xl font-black">{title}</h1>{subtitle && <p className="mt-2 text-slate-400">{subtitle}</p>}</div>
    {action}
  </div>
}

function Alert({ error, message }) {
  if (!error && !message) return null
  return <p className={`mt-4 rounded-xl px-4 py-3 ${error ? 'bg-red-950/60 text-red-300' : 'bg-emerald-950/60 text-emerald-300'}`}>{error || message}</p>
}

function Home() {
  return <Shell><section className="grid items-center gap-10 py-16 md:grid-cols-2">
    <div>
      <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-sm text-amber-300"><Zap size={15}/> Live multiplayer trivia</div>
      <h1 className="text-5xl font-black leading-tight md:text-6xl">Compete. Think fast. <span className="text-amber-400">Own the arena.</span></h1>
      <p className="mt-6 max-w-xl text-lg text-slate-400">A live quiz competition platform for schools, universities, churches, teams and event organizers.</p>
      <div className="mt-8 flex flex-wrap gap-3"><Link className={buttonClass} to="/register">Create an organization</Link><Link className={secondaryButtonClass} to="/join">Join a competition</Link></div>
    </div>
    <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-800 p-8 shadow-2xl">
      <div className="mb-8 flex items-center justify-between"><span className="text-sm text-slate-400">LIVE ARENA PREVIEW</span><span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">LIVE</span></div>
      <p className="text-sm text-slate-400">QUESTION 04 / 10</p><h2 className="mt-3 text-2xl font-bold">Which planet is known as the Red Planet?</h2>
      <div className="mt-6 grid grid-cols-2 gap-3">{['A · Venus','B · Mars','C · Jupiter','D · Mercury'].map((x,i)=><div key={x} className={`rounded-xl border p-4 ${i===1?'border-emerald-400 bg-emerald-400/10':'border-slate-700 bg-slate-900'}`}>{x}</div>)}</div>
    </div>
  </section>
  <section className="grid gap-4 pb-10 md:grid-cols-3">{[[Building2,'Multi-organization','Independent workspaces with tenant isolation.'],[Users,'Live participation','Guest registration and synchronized questions.'],[ShieldCheck,'Fair scoring','Server-side timing, speed bonuses and streaks.']].map(([Icon,title,desc])=><div key={title} className="rounded-2xl border border-slate-800 bg-slate-900 p-6"><Icon className="mb-4 text-amber-400"/><h3 className="font-bold">{title}</h3><p className="mt-2 text-sm text-slate-400">{desc}</p></div>)}</section></Shell>
}

function Register() {
  const [form,setForm]=useState({name:'',slug:'',contact_email:'',owner_name:'',owner_email:'',password:''})
  const [message,setMessage]=useState(''); const [error,setError]=useState('')
  const update=e=>setForm({...form,[e.target.name]:e.target.value})
  const submit=async e=>{
    e.preventDefault(); setError(''); setMessage('')
    try {
      const r=await api.post('/organizations/register',form)
      setMessage(`Organization registered. Status: ${r.data.status}. Await platform approval.`)
      setForm({name:'',slug:'',contact_email:'',owner_name:'',owner_email:'',password:''})
    } catch(err) { setError(errorText(err,'Registration failed')) }
  }
  return <Shell><div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8">
    <PageTitle title="Create your organization" subtitle="Register your workspace on QuizArena."/>
    <form onSubmit={submit} className="space-y-3">{[['name','Organization name'],['slug','Workspace slug (lowercase)'],['contact_email','Organization email'],['owner_name','Owner full name'],['owner_email','Owner email'],['password','Password']].map(([name,label])=>
      <input key={name} required name={name} type={name==='password'?'password':'text'} minLength={name==='password'?10:undefined} placeholder={label} value={form[name]} onChange={update} className={inputClass}/>
    )}<button className={`w-full ${buttonClass}`}>Register organization</button></form>
    <Alert error={error} message={message}/>
  </div></Shell>
}

function Login({platform=false}) {
  const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [error,setError]=useState('')
  const navigate=useNavigate()
  const submit=async e=>{
    e.preventDefault(); setError('')
    try {
      const r=await api.post(platform?'/auth/platform/login':'/auth/login',{email,password})
      localStorage.setItem('qa_token',r.data.access_token)
      localStorage.setItem('qa_role',platform?'platform':'organization')
      navigate(platform?'/platform':'/workspace')
    } catch(err) { setError(errorText(err,'Login failed')) }
  }
  return <Shell><div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8">
    <PageTitle title={platform?'Platform administrator':'Organization login'}/>
    <form onSubmit={submit} className="space-y-3"><input type="email" required placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} className={inputClass}/><input type="password" required placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} className={inputClass}/><button className={`w-full ${buttonClass}`}><LogIn className="mr-2 inline" size={17}/>Sign in</button></form>
    <Alert error={error}/>
  </div></Shell>
}

function PlatformAdmin() {
  const [organizations,setOrganizations]=useState([]); const [error,setError]=useState('')
  const load=async()=>{try{const r=await api.get('/platform/organizations');setOrganizations(r.data)}catch(err){setError(errorText(err,'Could not load organizations'))}}
  useEffect(()=>{if(localStorage.getItem('qa_role')==='platform')load()},[])
  const changeStatus=async(org,status)=>{try{await api.post(`/platform/organizations/${org.id}/${status}`);load()}catch(err){setError(errorText(err,'Could not update organization'))}}
  return <Shell>{localStorage.getItem('qa_role')!== 'platform'?<Alert error="Platform administrator authentication required"/>:<>
    <PageTitle title="Platform administration" subtitle="Approve or suspend organization workspaces."/>
    <div className="space-y-3">{organizations.map(org=><div key={org.id} className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 p-5"><div><h2 className="font-bold">{org.name}</h2><p className="text-sm text-slate-400">{org.slug} · {org.contact_email}</p><p className="mt-1 text-xs uppercase tracking-wider text-amber-300">{org.status}</p></div><div className="flex gap-2">{org.status!=='active'&&<button className={buttonClass} onClick={()=>changeStatus(org,'approve')}>Approve</button>}{org.status!=='suspended'&&<button className={secondaryButtonClass} onClick={()=>changeStatus(org,'suspend')}>Suspend</button>}</div></div>)}</div>
    <Alert error={error}/>
  </>}</Shell>
}

function Workspace() {
  const [orgId,setOrgId]=useState(localStorage.getItem('qa_org_id')||'')
  const [workspace,setWorkspace]=useState(null); const [competitions,setCompetitions]=useState([])
  const [questions,setQuestions]=useState([]); const [error,setError]=useState('')
  const [tab,setTab]=useState('competitions')
  const [competitionForm,setCompetitionForm]=useState({title:'',description:'',question_time_limit:30})
  const [questionForm,setQuestionForm]=useState({text:'',category:'General',difficulty:'medium',explanation:'',options:[{text:'',is_correct:false},{text:'',is_correct:false},{text:'',is_correct:false},{text:'',is_correct:false}]})
  const [selectedCompetition,setSelectedCompetition]=useState(null)
  const [session,setSession]=useState(null); const [leaderboard,setLeaderboard]=useState([]); const [message,setMessage]=useState('')
  const navigate=useNavigate()

  const load=async(id=orgId)=>{
    if(!id) return
    setError(''); setMessage('')
    try {
      const me=await api.get(`/organizations/${id}/me`)
      setWorkspace(me.data); localStorage.setItem('qa_org_id',id)
      const [cs,qs]=await Promise.all([api.get(`/organizations/${id}/competitions`),api.get(`/organizations/${id}/questions`)])
      setCompetitions(cs.data); setQuestions(qs.data)
    } catch(err) { setWorkspace(null); setError(errorText(err,'Could not load organization')) }
  }
  useEffect(()=>{if(orgId&&localStorage.getItem('qa_token'))load(orgId)},[])

  const createCompetition=async e=>{
    e.preventDefault(); setError(''); setMessage('')
    try { const r=await api.post(`/organizations/${orgId}/competitions`,competitionForm); setCompetitionForm({title:'',description:'',question_time_limit:30}); setMessage(`Competition created: ${r.data.competition_code}`); load() } catch(err) { setError(errorText(err,'Could not create competition')) }
  }
  const createQuestion=async e=>{
    e.preventDefault(); setError('')
    try { await api.post(`/organizations/${orgId}/questions`,questionForm); setQuestionForm({text:'',category:'General',difficulty:'medium',explanation:'',options:[{text:'',is_correct:false},{text:'',is_correct:false},{text:'',is_correct:false},{text:'',is_correct:false}]}); setMessage('Question created'); load() } catch(err) { setError(errorText(err,'Could not create question')) }
  }
  const updateCorrect=(index)=>setQuestionForm({...questionForm,options:questionForm.options.map((o,i)=>({...o,is_correct:i===index}))})
  const publish=async competition=>{
    setError(''); setMessage('')
    try { await api.post(`/organizations/${orgId}/competitions/${competition.id}/publish`); setMessage('Competition published'); load() } catch(err) { setError(errorText(err,'Could not publish competition')) }
  }
  const attachQuestion=async(questionId)=>{
    if(!selectedCompetition) return
    try { await api.post(`/organizations/${orgId}/competitions/${selectedCompetition.id}/questions`,{question_id:questionId,sequence:1,time_limit_seconds:selectedCompetition.question_time_limit||30}); setMessage('Question attached'); } catch(err) { setError(errorText(err,'Could not attach question')) }
  }
  const createSession=async competition=>{
    setError(''); setMessage('')
    try { const r=await api.post(`/sessions/competitions/${competition.id}/create`,null,{params:{organization_id:orgId}}); setSession(r.data); setMessage(`Session created: ${r.data.id}`) } catch(err) { setError(errorText(err,'Could not create session')) }
  }
  const startSession=async()=>{
    if(!session) return
    try { const r=await api.post(`/sessions/${session.id}/start`); setSession({...session,status:r.data.status,current_question_id:r.data.question_id}); setMessage('Session started') } catch(err) { setError(errorText(err,'Could not start session')) }
  }
  const advanceSession=async()=>{
    if(!session) return
    try { const r=await api.post(`/sessions/${session.id}/advance`); setSession({...session,status:r.data.status}); setMessage(r.data.status==='completed'?'Competition completed':'Question advanced') } catch(err) { setError(errorText(err,'Could not advance session')) }
  }
  const loadLeaderboard=async()=>{
    if(!session) return
    try { const r=await api.get(`/sessions/${session.id}/leaderboard`); setLeaderboard(r.data) } catch(err) { setError(errorText(err,'Could not load leaderboard')) }
  }
  const openArena=()=>navigate(session?`/arena/${session.id}`:'/join')

  if(!localStorage.getItem('qa_token')) return <Shell><Alert error="Organization authentication required"/><Link className={buttonClass} to="/login">Sign in</Link></Shell>

  return <Shell><PageTitle title={workspace?workspace.organization.name:'Organization workspace'} subtitle={workspace?`Role: ${workspace.role} · Status: ${workspace.organization.status}`:'Enter your organization ID'} action={<input value={orgId} onChange={e=>setOrgId(e.target.value)} onBlur={()=>load()} placeholder="Organization UUID" className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2"/>}/>
    <div className="mb-6 flex gap-2">{['competitions','questions','live'].map(value=><button key={value} onClick={()=>setTab(value)} className={tab===value?buttonClass:secondaryButtonClass}>{value[0].toUpperCase()+value.slice(1)}</button>)}</div>
    <Alert error={error} message={message}/>
    {tab==='competitions'&&<div className="grid gap-6 md:grid-cols-[320px_1fr]">
      <form onSubmit={createCompetition} className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><h2 className="mb-4 flex items-center gap-2 font-bold"><PlusCircle size={18} className="text-amber-400"/> New competition</h2><div className="space-y-3"><input required minLength={3} placeholder="Competition title" value={competitionForm.title} onChange={e=>setCompetitionForm({...competitionForm,title:e.target.value})} className={inputClass}/><textarea placeholder="Description" value={competitionForm.description} onChange={e=>setCompetitionForm({...competitionForm,description:e.target.value})} className={inputClass}/><input type="number" min="5" max="180" value={competitionForm.question_time_limit} onChange={e=>setCompetitionForm({...competitionForm,question_time_limit:Number(e.target.value)})} className={inputClass}/><button className={`w-full ${buttonClass}`}>Create competition</button></div></form>
      <div className="space-y-3">{competitions.map(comp=><div key={comp.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><div className="flex items-start justify-between"><div><h2 className="font-bold">{comp.title}</h2><p className="text-sm text-slate-400">{comp.description||'No description'} · Code: {comp.competition_code}</p></div><span className="rounded-full border border-slate-700 px-3 py-1 text-xs uppercase text-amber-300">{comp.status}</span></div><div className="mt-4 flex flex-wrap gap-2">{comp.status==='draft'&&<button className={secondaryButtonClass} onClick={()=>publish(comp)}>Publish</button>}<button className={secondaryButtonClass} onClick={()=>setSelectedCompetition(comp)}>Attach question</button>{comp.status==='published'&&<button className={buttonClass} onClick={()=>createSession(comp)}><Play className="mr-1 inline" size={15}/>Create session</button>}</div></div>)}</div>
    </div>}
    {tab==='questions'&&<div className="grid gap-6 md:grid-cols-[420px_1fr]">
      <form onSubmit={createQuestion} className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><h2 className="mb-4 font-bold">New question</h2><div className="space-y-3"><textarea required minLength={5} placeholder="Question text" value={questionForm.text} onChange={e=>setQuestionForm({...questionForm,text:e.target.value})} className={inputClass}/><div className="grid grid-cols-2 gap-3"><input placeholder="Category" value={questionForm.category} onChange={e=>setQuestionForm({...questionForm,category:e.target.value})} className={inputClass}/><select value={questionForm.difficulty} onChange={e=>setQuestionForm({...questionForm,difficulty:e.target.value})} className={inputClass}><option>easy</option><option>medium</option><option>hard</option></select></div>{questionForm.options.map((option,index)=><div key={index} className="flex gap-2"><input required placeholder={`Option ${index+1}`} value={option.text} onChange={e=>setQuestionForm({...questionForm,options:questionForm.options.map((o,i)=>i===index?{...o,text:e.target.value}:o)})} className={inputClass}/><label className="flex shrink-0 items-center gap-1 text-xs text-slate-300"><input type="radio" name="correct" checked={option.is_correct} onChange={()=>updateCorrect(index)}/>Correct</label></div>)}<textarea placeholder="Explanation" value={questionForm.explanation} onChange={e=>setQuestionForm({...questionForm,explanation:e.target.value})} className={inputClass}/><button className={`w-full ${buttonClass}`}>Create question</button></div></form>
      <div className="space-y-3">{questions.map(q=><div key={q.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><h2 className="font-bold">{q.text}</h2><p className="mt-2 text-sm text-slate-400">{q.category} · {q.difficulty}</p>{selectedCompetition&&<button className={`${secondaryButtonClass} mt-3`} onClick={()=>attachQuestion(q.id)}>Attach to {selectedCompetition.title}</button>}</div>)}</div>
    </div>}
    {tab==='live'&&<div className="grid gap-6 md:grid-cols-2"><div className="rounded-2xl border border-slate-800 bg-slate-900 p-6"><h2 className="text-xl font-bold">Live session</h2>{session?<div className="mt-4 space-y-3"><p className="text-slate-400">Session ID</p><code className="block break-all text-sm text-amber-300">{session.id}</code><p>Status: <strong>{session.status}</strong></p><div className="flex flex-wrap gap-2"><button className={buttonClass} onClick={startSession}><Radio className="mr-1 inline" size={15}/>Start</button><button className={secondaryButtonClass} onClick={advanceSession}>Advance / reveal</button><button className={secondaryButtonClass} onClick={openArena}>Open arena</button></div></div>:<p className="mt-4 text-slate-400">Create a session from a published competition.</p>}</div><div className="rounded-2xl border border-slate-800 bg-slate-900 p-6"><div className="flex items-center justify-between"><h2 className="text-xl font-bold">Leaderboard</h2><button className={secondaryButtonClass} onClick={loadLeaderboard}>Refresh</button></div><div className="mt-4 space-y-2">{leaderboard.map(row=><div key={row.rank} className="flex justify-between rounded-xl bg-slate-950 px-4 py-3"><span>{row.rank}. {row.display_name}</span><strong>{row.points} pts</strong></div>)}</div></div></div>}
  </Shell>
}

function JoinArena() {
  const [code,setCode]=useState(localStorage.getItem('qa_join_code')||'')
  const [competition,setCompetition]=useState(null); const [displayName,setDisplayName]=useState('')
  const [error,setError]=useState(''); const navigate=useNavigate()
  const lookup=async e=>{
    e?.preventDefault(); setError('')
    try { const r=await api.get(`/public/competitions/${code}`); setCompetition(r.data); localStorage.setItem('qa_join_code',code) } catch(err) { setCompetition(null); setError(errorText(err,'Competition not found')) }
  }
  const register=async e=>{
    e.preventDefault(); setError('')
    try {
      const r=await api.post(`/public/competitions/${code}/register`,{display_name:displayName})
      localStorage.setItem('qa_participant_token',r.data.participant_token)
      localStorage.setItem('qa_session_id',r.data.session_id||competition.session_id||'')
      if(r.data.session_id||competition.session_id) navigate(`/arena/${r.data.session_id||competition.session_id}`)
      else setError('You are registered. The session has not been created yet.')
    } catch(err) { setError(errorText(err,'Could not register')) }
  }
  return <Shell><div className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-8"><PageTitle title="Join a competition" subtitle="Enter the six-character arena code."/>  <form onSubmit={lookup} className="flex gap-2"><input required maxLength={12} placeholder="ARENA CODE" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} className={inputClass}/><button className={buttonClass}>Find</button></form><Alert error={error}/>{competition&&<form onSubmit={register} className="mt-6 space-y-3"><div className="rounded-xl bg-slate-950 p-4"><h2 className="font-bold">{competition.title}</h2><p className="mt-1 text-sm text-slate-400">Session: {competition.session_status||'not created'}</p></div><input required minLength={2} maxLength={80} placeholder="Display name" value={displayName} onChange={e=>setDisplayName(e.target.value)} className={inputClass}/><button className={`w-full ${buttonClass}`}>Enter arena</button></form>}</div></Shell>
}

function Arena() {
  const {sessionId}=useParams()
  const [question,setQuestion]=useState(null); const [message,setMessage]=useState(''); const [error,setError]=useState('')
  const [selected,setSelected]=useState(''); const [leaderboard,setLeaderboard]=useState([]); const [status,setStatus]=useState('')
  const token=localStorage.getItem('qa_participant_token')

  const loadQuestion=async()=>{
    setError('')
    try { const r=await api.get(`/sessions/${sessionId}/question`); setQuestion(r.data); setStatus('live') } catch(err) { setQuestion(null); setStatus(err.response?.status===404?'waiting':'error'); setError(errorText(err,'Waiting for the next question')) }
  }
  const loadLeaderboard=async()=>{try{const r=await api.get(`/sessions/${sessionId}/leaderboard`);setLeaderboard(r.data)}catch(err){setError(errorText(err,'Could not load leaderboard'))}}
  useEffect(()=>{
    loadQuestion(); loadLeaderboard()
    const protocol=location.protocol==='https:'?'wss':'ws'
    const apiUrl=new URL(api.defaults.baseURL)
    const ws=new WebSocket(`${protocol}://${apiUrl.host}/api/v1/ws/v1/sessions/${sessionId}?participant_token=${encodeURIComponent(token||'')}`)
    ws.onmessage=e=>{
      const event=JSON.parse(e.data)
      if(event.type==='question.released'||event.type==='connected') loadQuestion()
      if(event.type==='competition.completed')setStatus('completed')
    }
    return ()=>ws.close()
  },[sessionId])

  const submit=async e=>{
    e.preventDefault(); setError(''); setMessage('')
    if(!token){setError('Participant token missing. Register again to join.');return}
    try { const r=await api.post(`/sessions/${sessionId}/answer`,{selected_option_id:selected},{headers:{'X-Participant-Token':token}}); setMessage(r.data.message) } catch(err) { setError(errorText(err,'Could not submit answer')) }
  }
  return <Shell><div className="mx-auto max-w-3xl">
    <PageTitle title="Live arena" subtitle={`Session ${sessionId}`} action={<span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">{status==='live'?'LIVE':status}</span>}/>
    {!token&&<Alert error="Register through Join Arena to receive a participant token."/>}
    {question?<form onSubmit={submit} className="rounded-3xl border border-slate-800 bg-slate-900 p-8"><h2 className="text-2xl font-bold">{question.text}</h2><div className="mt-6 grid gap-3 md:grid-cols-2">{question.options.map(option=><label key={option.id} className={`cursor-pointer rounded-xl border p-4 ${selected===option.id?'border-amber-400 bg-amber-400/10':'border-slate-700 bg-slate-950'}`}><input type="radio" name="answer" value={option.id} checked={selected===option.id} onChange={()=>setSelected(option.id)} className="mr-3"/>{option.text}</label>)}</div><button disabled={!selected} className={`mt-6 w-full ${buttonClass}`}>Submit answer</button></form>:<div className="rounded-3xl border border-slate-800 bg-slate-900 p-12 text-center"><Radio className="mx-auto mb-4 text-amber-400"/><h2 className="text-xl font-bold">Waiting for the host</h2><p className="mt-2 text-slate-400">This arena updates automatically when a question is released.</p></div>}
    <Alert error={error} message={message}/>
    {leaderboard.length>0&&<div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6"><h2 className="mb-4 font-bold">Leaderboard</h2>{leaderboard.map(row=><div key={row.rank} className="flex justify-between border-b border-slate-800 py-3 last:border-0"><span>{row.rank}. {row.display_name}</span><strong>{row.points} pts</strong></div>)}</div>}
  </div></Shell>
}

export default function App() {
  return <Routes>
    <Route path="/" element={<Home/>}/>
    <Route path="/register" element={<Register/>}/>
    <Route path="/login" element={<Login/>}/>
    <Route path="/platform-login" element={<Login platform/>}/>
    <Route path="/platform" element={<PlatformAdmin/>}/>
    <Route path="/workspace" element={<Workspace/>}/>
    <Route path="/join" element={<JoinArena/>}/>
    <Route path="/arena/:sessionId" element={<Arena/>}/>
    <Route path="*" element={<Home/>}/>
  </Routes>
}
