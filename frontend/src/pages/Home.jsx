import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Radio,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react'
import { Badge, Card, Shell, buttonClass, secondaryButtonClass } from '../components/ui'

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Author & Organize',
    description:
      'Build your organization question bank manually or generate reviewed multiple-choice drafts from your own study materials.',
    icon: FileText,
  },
  {
    step: '02',
    title: 'Publish & Share Code',
    description:
      'Assemble ordered competitions with custom timers and scoring rules, publish when ready, and share the six-character arena code.',
    icon: Layers,
  },
  {
    step: '03',
    title: 'Host & Compete Live',
    description:
      'Start a live session, release questions in real time over WebSockets, reveal explanations, and display live leaderboards.',
    icon: Radio,
  },
]

const CAPABILITIES = [
  {
    id: 'competitions',
    icon: Layers,
    title: 'Create and Manage Competitions',
    description:
      'Maintain a reusable, searchable question bank scoped to your organization. Attach questions to draft competitions, reorder sequences, set per-question time limits, and freeze immutable snapshots before a live session begins.',
    points: [
      'Role-based team access (Owner, Admin, Editor, Viewer)',
      'Custom base, speed bonus, and streak scoring rules',
      'Draft-to-published workflow with audit logging',
    ],
  },
  {
    id: 'ai-generation',
    icon: Sparkles,
    title: 'AI-Powered Question Generation',
    description:
      'Turn lecture notes, Markdown files, or PDF documents into structured four-option question drafts. Every draft enters a staging queue so editors can inspect, refine, approve, or reject before saving.',
    points: [
      'Supports pasted text and .pdf, .txt, and .md uploads',
      'Configurable topic, difficulty, cognitive level, and count',
      'Human-in-the-loop review before entering any competition',
    ],
  },
  {
    id: 'realtime',
    icon: Users,
    title: 'Real-Time Multiplayer Experience',
    description:
      'Participants join directly with an arena code and display name—no account friction. Synchronized question release, live countdown timers, spectator view, and automatic reconnect replay keep everyone aligned.',
    points: [
      'Guest player registration and spectator viewing mode',
      'Manual host control or automatic deadline advancement',
      'Scoped WebSocket tickets with sequence-based reconnect replay',
    ],
  },
  {
    id: 'scoring',
    icon: Trophy,
    title: 'Leaderboards and Scoring',
    description:
      'Every answer is validated and timed server-side. QuizArena records an immutable score ledger per question, calculating base points, speed bonuses, and active streaks transparently.',
    points: [
      'Server-enforced response deadlines and duplicate prevention',
      'Live rank updates after each answer reveal',
      'Final podium results and accuracy breakdown',
    ],
  },
]

export default function Home() {
  const location = useLocation()

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.slice(1)
      const el = document.getElementById(id)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }, [location.hash])

  return (
    <Shell fullBleed>
      {/* Hero */}
      <section className="border-b border-[#E7E4DC]">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 md:grid-cols-[1.08fr_0.92fr] md:py-20">
          <div>
            <Badge variant="navy" className="mb-4">
              Multi-tenant live quiz platform
            </Badge>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-[#242424] sm:text-4xl lg:text-[44px] lg:leading-[1.14]">
              Turn Knowledge Into Competition.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#686868] sm:text-lg">
              Create engaging real-time quiz competitions, challenge participants, and turn learning into an exciting shared experience.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link to="/register" className={`${buttonClass} !h-10 !px-5`}>
                Get Started <ArrowRight size={15} />
              </Link>
              <a href="#features" className={`${secondaryButtonClass} !h-10 !px-5`}>
                Explore Features
              </a>
              <Link
                to="/join"
                className="inline-flex h-10 items-center px-3 text-sm font-medium text-[#253B53] hover:underline"
              >
                Join with arena code
              </Link>
            </div>
          </div>

          {/* Restrained interface preview */}
          <Card className="overflow-hidden border-[#D9D5CB] shadow-[0_4px_16px_rgba(36,36,36,0.05)]">
            <div className="flex items-center justify-between border-b border-[#E7E4DC] bg-[#FAF9F6] px-5 py-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#686868]">
                <span className="h-2 w-2 rounded-full bg-[#34785B]" />
                <span>Live Session · Question 4 of 10</span>
              </div>
              <Badge variant="navy">
                <Clock size={12} /> 18s
              </Badge>
            </div>
            <div className="p-5 sm:p-6">
              <p className="text-xs font-medium text-[#686868]">Biology · Medium</p>
              <h2 className="mt-1.5 text-lg font-semibold leading-snug text-[#242424]">
                Which organelle generates most of a eukaryotic cell&apos;s supply of ATP?
              </h2>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {[
                  { id: 'A', text: 'Golgi apparatus', active: false },
                  { id: 'B', text: 'Mitochondria', active: true },
                  { id: 'C', text: 'Ribosome', active: false },
                  { id: 'D', text: 'Lysosome', active: false },
                ].map((opt) => (
                  <div
                    key={opt.id}
                    className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm ${
                      opt.active
                        ? 'border-[#34785B] bg-[#34785B]/8 font-medium text-[#242424]'
                        : 'border-[#E7E4DC] bg-white text-[#686868]'
                    }`}
                  >
                    <span>
                      <strong className="mr-2 font-semibold text-[#242424]">{opt.id}.</strong>
                      {opt.text}
                    </span>
                    {opt.active && <CheckCircle2 size={15} className="text-[#34785B]" />}
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-[#E7E4DC] pt-3.5 text-xs text-[#686868]">
                <span>Leaderboard updates automatically on reveal</span>
                <span className="font-medium text-[#253B53]">Server-validated scoring</span>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* 1. How QuizArena Works */}
      <section id="how-it-works" className="scroll-mt-20 border-b border-[#E7E4DC] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#477C76]">Workflow</p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#242424]">
              How QuizArena Works
            </h2>
            <p className="mt-2 text-sm text-[#686868]">
              Go from source material to a synchronized live competition in three straightforward steps.
            </p>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.step}
                  className="rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E7E4DC] bg-white text-[#253B53]">
                      <Icon size={16} />
                    </span>
                    <span className="text-xs font-semibold text-[#929292]">{item.step}</span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-[#242424]">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#686868]">{item.description}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 2-5. Core Capabilities */}
      <section id="features" className="scroll-mt-20 border-b border-[#E7E4DC]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#477C76]">Capabilities</p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#242424]">
              Built for Structured Authoring and Live Delivery
            </h2>
            <p className="mt-2 text-sm text-[#686868]">
              Every tool your organization needs to prepare assessments, collaborate with editors, and run fair live sessions.
            </p>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon
              return (
                <Card key={cap.id} className="p-6">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E7E4DC] bg-[#F3F1EB] text-[#253B53]">
                      <Icon size={18} />
                    </span>
                    <h3 className="text-base font-semibold text-[#242424]">{cap.title}</h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#686868]">{cap.description}</p>
                  <ul className="mt-4 space-y-2 border-t border-[#E7E4DC] pt-4 text-sm text-[#242424]">
                    {cap.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#477C76]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )
            })}
          </div>
        </div>
      </section>

      {/* 6. About & Get Started */}
      <section id="about" className="scroll-mt-20 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="grid gap-8 rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-6 sm:p-8 md:grid-cols-[1.2fr_0.8fr] md:items-center">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#477C76]">
                <Award size={14} /> About QuizArena
              </div>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#242424]">
                Ready to run your next live competition?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#686868]">
                QuizArena provides isolated organization workspaces for schools, universities, student clubs, churches, and event teams. Register your organization to start authoring, or enter an arena code to participate.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 md:justify-end">
              <Link to="/register" className={`${buttonClass} !h-10 !px-5`}>
                Get Started <ArrowRight size={15} />
              </Link>
              <Link to="/join" className={`${secondaryButtonClass} !h-10 !px-5`}>
                Join Arena
              </Link>
            </div>
          </div>
        </div>
      </section>
    </Shell>
  )
}
