import { Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import { Login, Register } from './pages/AuthPages'
import PlatformAdmin from './pages/PlatformAdmin'
import Workspace from './pages/Workspace'
import AIGenerator from './pages/AIGenerator'
import JoinArena from './pages/JoinArena'
import Arena from './pages/Arena'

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
