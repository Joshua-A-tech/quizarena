import { useState } from 'react'
import { Link, Routes, Route, useNavigate } from 'react-router-dom'
import { Trophy, Building2, ShieldCheck, Users, Zap, LogIn, PlusCircle } from 'lucide-react'
import api from './api'

function Shell({ children }) {
  return <div className="min-h-screen bg-slate-950 text-slate-100">
    <header className="border-b border-slate-800 bg-slate-900/80">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link to="/" className="flex items-center gap-2 text-xl font-black"><Trophy className="text-amber-400"/> QuizArena</Link>
        <nav className="flex gap-4 text-sm text-slate-300"><Link to="/register">Create organization</Link><Link to="/login">Organization login</Link><Link to="/platform-login">Platform login</Link></nav>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
  </div>
}
function Home() {
  return <Shell><section className="grid items-center gap-10 py-16 md:grid-cols-2">
    <div><div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-sm text-amber-300"><Zap size={15}/> Live multiplayer trivia</div>
      <h1 className="text-5xl font-black leading-tight md:text-6xl">Compete. Think fast. <span className="text-amber-400">Own the arena.</span></h1>
      <p className="mt-6 max-w-xl text-lg text-slate-400">A live quiz competition platform for schools, universities, churches, teams and event organizers.</p>
      <div className="mt-8 flex flex-wrap gap-3"><Link className="rounded-xl bg-amber-400 px-5 py-3 font-bold text-slate-950" to="/register">Create an organization</Link><Link className="rounded-xl border border-slate-700 px-5 py-3" to="/login">Sign in</Link></div>
    </div>
    <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-800 p-8 shadow-2xl">
      <div className="mb-8 flex items-center justify-between"><span className="text-sm text-slate-400">LIVE ARENA PREVIEW</span><span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">● LIVE</span></div>
      <p className="text-sm text-slate-400">QUESTION 04 / 10</p><h2 className="mt-3 text-2xl font-bold">Which planet is known as the Red Planet?</h2>
      <div className="mt-6 grid grid-cols-2 gap-3">{['A · Venus','B · Mars','C · Jupiter','D · Mercury'].map((x,i)=><div key={x} className={`rounded-xl border p-4 ${i===1?'border-emerald-400 bg-emerald-400/10':'border-slate-700 bg-slate-900'}`}>{x}</div>)}</div>
      <div className="mt-8 flex items-center justify-between text-sm text-slate-400"><span>1,248 players connected</span><span>00:18 remaining</span></div>
    </div>
  </section>
  <section className="grid gap-4 pb-10 md:grid-cols-3">{[[Building2,'Multi-organization','Independent workspaces with tenant isolation.'],[Users,'Live participation','Guest registration and synchronized questions.'],[ShieldCheck,'Fair scoring','Server-side timing, speed bonuses and streaks.']].map(([Icon,title,desc])=><div key={title} className="rounded-2xl border border-slate-800 bg-slate-900 p-6"><Icon className="mb-4 text-amber-400"/><h3 className="font-bold">{title}</h3><p className="mt-2 text-sm text-slate-400">{desc}</p></div>)}</section></Shell>
}
function Register() {
 const [form,setForm]=useState({name:'',slug:'',contact_email:'',owner_name:'',owner_email:'',password:''})
 const [message,setMessage]=useState(''); const [error,setError]=useState('')
 const update=e=>setForm({...form,[e.target.name]:e.target.value})
 const submit=async e=>{e.preventDefault();setError('');setMessage('');try{const r=await api.post('/organizations/register',form);setMessage(`Organization registered. Status: ${r.data.status}. Await platform approval.`)}catch(err){setError(err.response?.data?.detail||'Registration failed')}}
 return <Shell><div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8"><h1 className="text-3xl font-bold">Create your organization</h1><p className="mb-6 mt-2 text-slate-400">Register your workspace on QuizArena.</p><form onSubmit={submit} className="space-y-3">{[['name','Organization name'],['slug','Workspace slug (lowercase)'],['contact_email','Organization email'],['owner_name','Owner full name'],['owner_email','Owner email'],['password','Password']].map(([name,label])=><input key={name} required name={name} type={name==='password'?'password':'text'} minLength={name==='password'?10:undefined} placeholder={label} value={form[name]} onChange={update} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-amber-400"/>)}
 <button className="w-full rounded-xl bg-amber-400 py-3 font-bold text-slate-950">Register organization</button></form>{message&&<p className="mt-4 text-emerald-300">{message}</p>}{error&&<p className="mt-4 text-red-300">{error}</p>}</div></Shell>
}
function Login({platform=false}) {
 const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [error,setError]=useState('')
 const navigate=useNavigate()
 const submit=async e=>{e.preventDefault();try{const r=await api.post(platform?'/auth/platform/login':'/auth/login',{email,password});localStorage.setItem('qa_token',r.data.access_token);navigate('/workspace')}catch(err){setError(err.response?.data?.detail||'Login failed')}}
 return <Shell><div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8"><h1 className="text-2xl font-bold">{platform?'Platform administrator':'Organization'} login</h1><form onSubmit={submit} className="mt-6 space-y-3"><input type="email" required placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3"/><input type="password" required placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3"/><button className="w-full rounded-xl bg-amber-400 p-3 font-bold text-slate-950"><LogIn className="mr-2 inline" size={17}/>Sign in</button></form>{error&&<p className="mt-4 text-red-300">{error}</p>}</div></Shell>
}
function Workspace() {
 const [orgId,setOrgId]=useState('');const [data,setData]=useState(null);const [error,setError]=useState('')
 const load=async()=>{try{const r=await api.get(`/organizations/${orgId}/me`);setData(r.data);setError('')}catch(e){setError(e.response?.data?.detail||'Could not load organization')}}
 return <Shell><h1 className="text-3xl font-bold">Workspace access</h1><p className="mt-2 text-slate-400">Enter your organization ID to load your membership.</p><div className="mt-6 flex max-w-xl gap-2"><input value={orgId} onChange={e=>setOrgId(e.target.value)} placeholder="Organization UUID" className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 p-3"/><button onClick={load} className="rounded-xl bg-amber-400 px-5 font-bold text-slate-950">Load</button></div>{data&&<div className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-6"><h2 className="text-xl font-bold">{data.organization.name}</h2><p className="text-slate-400">Role: {data.role} · Status: {data.organization.status}</p><p className="mt-2 text-sm text-slate-400">Organization workspace API is available. Competition management screens are the next UI expansion.</p></div>}{error&&<p className="mt-4 text-red-300">{error}</p>}</Shell>
}
export default function App(){return <Routes><Route path="/" element={<Home/>}/><Route path="/register" element={<Register/>}/><Route path="/login" element={<Login/>}/><Route path="/platform-login" element={<Login platform/>}/><Route path="/workspace" element={<Workspace/>}/><Route path="*" element={<Home/>}/></Routes>}
