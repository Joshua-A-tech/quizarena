import { Link, Route, Routes } from 'react-router-dom'
import { Building2, ShieldCheck, Users, Zap } from 'lucide-react'
import { Shell, buttonClass, secondaryButtonClass } from './components/ui'
import { Login, Register } from './pages/AuthPages'
import PlatformAdmin from './pages/PlatformAdmin'
import Workspace from './pages/Workspace'
import AIGenerator from './pages/AIGenerator'
import JoinArena from './pages/JoinArena'
import Arena from './pages/Arena'

function Home() {
  return (
    <Shell>
      <section className="grid items-center gap-10 py-16 md:grid-cols-2">
        <div>
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-sm text-amber-300">
            <Zap size={15} /> Live multiplayer trivia
          </div>
          <h1 className="text-5xl font-black leading-tight md:text-6xl">
            Compete. Think fast. <span className="text-amber-400">Own the arena.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-slate-400">
            A live quiz competition platform for schools, universities, churches, teams and event organizers.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link className={buttonClass} to="/register">Create an organization</Link>
            <Link className={secondaryButtonClass} to="/join">Join a competition</Link>
          </div>
        </div>
        <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-800 p-8 shadow-2xl">
          <div className="mb-8 flex items-center justify-between">
            <span className="text-sm text-slate-400">LIVE ARENA PREVIEW</span>
            <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">LIVE</span>
          </div>
          <p className="text-sm text-slate-400">QUESTION 04 / 10</p>
          <h2 className="mt-3 text-2xl font-bold">Which planet is known as the Red Planet?</h2>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {['A · Venus', 'B · Mars', 'C · Jupiter', 'D · Mercury'].map((x, i) => (
              <div
                key={x}
                className={`rounded-xl border p-4 ${
                  i === 1 ? 'border-emerald-400 bg-emerald-400/10' : 'border-slate-700 bg-slate-900'
                }`}
              >
                {x}
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="grid gap-4 pb-10 md:grid-cols-3">
        {[
          [Building2, 'Multi-organization', 'Independent workspaces with tenant isolation.'],
          [Users, 'Live participation', 'Guest registration, spectator mode and synchronized questions.'],
          [ShieldCheck, 'Fair scoring', 'Server-side timing, configurable speed bonuses and streaks.'],
        ].map(([Icon, title, desc]) => (
          <div key={title} className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <Icon className="mb-4 text-amber-400" />
            <h3 className="font-bold">{title}</h3>
            <p className="mt-2 text-sm text-slate-400">{desc}</p>
          </div>
        ))}
      </section>
    </Shell>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/register" element={<Register />} />
      <Route path="/login" element={<Login />} />
      <Route path="/platform-login" element={<Login platform />} />
      <Route path="/platform" element={<PlatformAdmin />} />
      <Route path="/workspace" element={<Workspace />} />
      <Route path="/ai-generator" element={<AIGenerator />} />
      <Route path="/join" element={<JoinArena />} />
      <Route path="/arena/:sessionId" element={<Arena />} />
      <Route path="*" element={<Home />} />
    </Routes>
  )
}
