// Seed demo data for landing-page screenshots (local dev only).
// Story: solo plumber/electrician juggling 4 customers, week of Jul 6–12 2026.
const BASE = 'http://localhost:3000/api'
const EMAIL = 'demo@verkview.eu'
const PASSWORD = 'TradesDemo-2026!x'

const j = (r) => r.json()
let token = null
const H = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` })

async function api(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: H(), body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${JSON.stringify(data).slice(0, 300)}`)
  return data
}

// --- auth ---
let auth = await fetch(BASE + '/auth/register', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: 'Luca Moretti' })
}).then(j)
if (!auth.accessToken) {
  auth = await fetch(BASE + '/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD })
  }).then(j)
}
token = auth.accessToken || auth.tokens?.accessToken
if (!token) throw new Error('No access token: ' + JSON.stringify(auth).slice(0, 300))
console.log('auth OK')

// --- projects ---
const mkProject = async (name, color) => (await api('POST', '/projects', { name, color })).project
const rossi = await mkProject('Rossi — Bathroom Reno', '#2563EB')
const bianchi = await mkProject('Bianchi — Rewiring', '#16A34A')
const ferri = await mkProject('Ferri — Kitchen', '#DB2777')
const aurora = await mkProject('Hotel Aurora — Maintenance', '#D97706')
console.log('projects OK')

// --- helpers ---
// Local-noon epoch ms for a July 2026 day (scheduledTime places it on the grid)
const day = (d) => new Date(2026, 6, d, 12, 0, 0).getTime()
const min = (h, m = 0) => h * 60 + m

const tasks = [
  // DONE (this week's completed work)
  { title: 'Demolition & disposal', sectionId: 'done', projectId: rossi.id, dueDate: day(6), scheduledTime: min(8), durationMinutes: 270 },
  { title: 'Rough-in plumbing', sectionId: 'done', projectId: rossi.id, dueDate: day(7), scheduledTime: min(8), durationMinutes: 360 },
  { title: 'Site survey & measurements', sectionId: 'done', projectId: ferri.id, dueDate: day(8), scheduledTime: min(17), durationMinutes: 60 },
  { title: 'Bathroom tiling — walls', sectionId: 'done', projectId: rossi.id, dueDate: day(9), scheduledTime: min(8), durationMinutes: 300 },
  // IN PROGRESS (today, one with a live timer — patched below)
  { title: 'Bathroom tiling — floor', sectionId: 'in-progress', projectId: rossi.id, dueDate: day(10), scheduledTime: min(8), durationMinutes: 270, timeTrackingEnabled: true, _timer: true },
  { title: 'Rewiring — 2nd floor sockets', sectionId: 'in-progress', projectId: bianchi.id, dueDate: day(13), scheduledTime: min(7, 30), durationMinutes: 420 },
  // REVIEW
  { title: 'Certification — waiting on inspector', sectionId: 'review', projectId: bianchi.id, dueDate: day(14), scheduledTime: min(8), durationMinutes: 60 },
  // TODO (near future, reminders on the customer-facing ones)
  { title: 'Order fixtures & towel rail', sectionId: 'todo', projectId: rossi.id, dueDate: day(10), description: '12 m² floor tiles already delivered. Missing: mixer tap, towel rail, mirror cabinet.' },
  { title: 'Send quote — Ferri kitchen', sectionId: 'todo', projectId: ferri.id, dueDate: day(15), scheduledTime: min(17), durationMinutes: 60, reminderOffsetMinutes: 30 },
  { title: 'Panel upgrade — order breakers', sectionId: 'todo', projectId: bianchi.id, dueDate: day(14) },
  { title: 'Boiler service — annual check', sectionId: 'todo', projectId: aurora.id, dueDate: day(16), scheduledTime: min(9), durationMinutes: 240, reminderOffsetMinutes: 60 },
  { title: 'Final check & handover', sectionId: 'todo', projectId: bianchi.id, dueDate: day(17), scheduledTime: min(8), durationMinutes: 120 },
  // Later in July (month view density)
  { title: 'Silicone & finishing touches', sectionId: 'todo', projectId: rossi.id, dueDate: day(21), scheduledTime: min(8), durationMinutes: 180 },
  { title: 'Replace ventilation filters', sectionId: 'todo', projectId: aurora.id, dueDate: day(22), scheduledTime: min(9), durationMinutes: 120 },
  // BACKLOG
  { title: 'Kitchen installation — first fix', sectionId: 'backlog', projectId: ferri.id, dueDate: day(28) },
  { title: 'Van service & tool inventory', sectionId: 'backlog' }
]

let timerTaskId = null
for (const t of tasks) {
  const { _timer, ...body } = t
  const created = (await api('POST', '/tasks', body)).task
  if (_timer) timerTaskId = created.id
}
console.log(`tasks OK (${tasks.length})`)

// Live timer: 2h 40m tracked, running since 25 min ago
await api('PATCH', `/tasks/${timerTaskId}`, {
  timerState: 'running',
  timeTracked: 9600,
  timerStartedAt: Date.now() - 25 * 60 * 1000
})
console.log('timer OK')

// --- working hours: Mon–Fri 07:00–16:00, weekend off ---
const on = { enabled: true, start: min(7), end: min(16) }
const off = { enabled: false, start: null, end: null }
await api('PATCH', '/working-hours', {
  monday: on, tuesday: on, wednesday: on, thursday: on, friday: on,
  saturday: off, sunday: off
})
console.log('working hours OK')
console.log('\nDone. Login: ' + EMAIL)
