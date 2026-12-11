import { useCallback, useEffect, useState, type FormEvent } from 'react'
import './App.css'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api'

type Role = 'patient' | 'caregiver' | 'admin'
type User = {
  id: string
  name: string
  email: string
  role: Role
  city: string
  caregiverProfile?: {
    bio: string
    experienceYears: number
    skills: string[]
    hourlyRate: number
    timezone: string
    status: string
  }
}
type Caregiver = User & {
  matchScore: number
  caregiverProfile: NonNullable<User['caregiverProfile']>
}
type Booking = {
  _id: string
  status: string
  scheduledAt: string
  durationHours: number
  amount: number
  careNeeds: string[]
  address: string
  patient: { name: string }
  caregiver: { name: string }
}
type Summary = {
  patients: number
  caregivers: number
  bookings: number
  transactions: number
  revenue: number
  failedJobs: number
  recentTransactions: { _id: string; amount: number; caregiver: { name: string } }[]
}
type ManagedCaregiver = User & {
  caregiverProfile: NonNullable<User['caregiverProfile']>
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('carematch-token') ?? '')
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!token) return
    void request<{ user: User }>('/auth/me', token)
      .then((result) => setUser(result.user))
      .catch(() => signOut())
  }, [token])

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)
    const form = new FormData(event.currentTarget)
    const isRegister = form.get('mode') === 'register'
    const path = isRegister ? '/auth/register' : '/auth/login'
    const body = isRegister
      ? {
          name: form.get('name'),
          email: form.get('email'),
          password: form.get('password'),
          role: form.get('role'),
          city: form.get('city'),
        }
      : { email: form.get('email'), password: form.get('password') }
    try {
      const result = await request<{ token: string; user: User }>(path, undefined, {
        method: 'POST',
        body: JSON.stringify(body),
      })
      localStorage.setItem('carematch-token', result.token)
      setToken(result.token)
      setUser(result.user)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setLoading(false)
    }
  }

  function signOut() {
    localStorage.removeItem('carematch-token')
    setToken('')
    setUser(null)
  }

  if (!token || !user) {
    return <AuthScreen onSubmit={submitAuth} loading={loading} error={error} />
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="CareMatch home">
          <span className="brand-mark">+</span> carematch
        </a>
        <div className="account">
          <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
          <span className="account-name">{user.name}</span>
          <button className="text-button" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <main className="main-content">
        <div className="welcome-row">
          <div>
            <p className="eyebrow">{user.role} workspace</p>
            <h1>{user.role === 'patient' ? 'Find the right care.' : user.role === 'caregiver' ? 'Your care schedule.' : 'Operations overview.'}</h1>
            <p className="muted">Thoughtful care, matched to every need.</p>
          </div>
          <span className="location-pill">⌖ &nbsp;{user.city || 'Singapore'}</span>
        </div>
        {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}
        {user.role === 'patient' && <PatientDashboard token={token} user={user} onNotice={setNotice} />}
        {user.role === 'caregiver' && <CaregiverDashboard token={token} onNotice={setNotice} />}
        {user.role === 'admin' && <AdminDashboard token={token} />}
      </main>
      <footer>CareMatch · Care that fits your life</footer>
    </div>
  )
}

function AuthScreen({ onSubmit, loading, error }: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  loading: boolean
  error: string
}) {
  const [register, setRegister] = useState(false)
  return (
    <main className="auth-page">
      <section className="auth-story">
        <a className="brand" href="/"><span className="brand-mark">+</span> carematch</a>
        <div className="story-copy">
          <span className="story-tag">CARE, MADE PERSONAL</span>
          <h1>Better days<br />start with<br /><em>the right care.</em></h1>
          <p>Find trusted care professionals who understand what matters to you.</p>
          <div className="story-stat"><strong>1:1</strong><span>care, thoughtfully matched<br />around your needs</span></div>
        </div>
        <span className="story-decoration">✳</span>
        <span className="story-credit">Care for every chapter.</span>
      </section>
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <p className="eyebrow">{register ? 'CREATE YOUR ACCOUNT' : 'WELCOME BACK'}</p>
          <h2>{register ? 'Join CareMatch' : 'Good to see you.'}</h2>
          <p className="muted">{register ? 'Let’s get your care journey started.' : 'Sign in to continue to your account.'}</p>
          <form onSubmit={onSubmit} className="form-stack">
            <input type="hidden" name="mode" value={register ? 'register' : 'login'} />
            {register && <>
              <label>Full name<input name="name" autoComplete="name" minLength={2} required placeholder="Your name" /></label>
              <label>I am joining as
                <select name="role" defaultValue="patient">
                  <option value="patient">Looking for care</option>
                  <option value="caregiver">A care professional</option>
                </select>
              </label>
              <label>City<input name="city" required minLength={2} defaultValue="Singapore" placeholder="e.g. Singapore" /></label>
            </>}
            <label>Email address<input name="email" type="email" autoComplete="email" required placeholder="you@example.com" /></label>
            <label>Password<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : 1} required placeholder={register ? 'At least 8 characters' : 'Your password'} /></label>
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="primary-button wide" disabled={loading}>{loading ? 'Please wait…' : register ? 'Create account' : 'Sign in'} <span>→</span></button>
          </form>
          <p className="switch-mode">{register ? 'Already have an account?' : 'New to CareMatch?'}{' '}
            <button className="link-button" onClick={() => setRegister(!register)}>{register ? 'Sign in' : 'Create an account'}</button>
          </p>
          {!register && <p className="demo-hint">Admin account is provisioned with the API seed script.</p>}
        </div>
      </section>
    </main>
  )
}

function PatientDashboard({ token, user, onNotice }: {
  token: string
  user: User
  onNotice: (message: string) => void
}) {
  const [caregivers, setCaregivers] = useState<Caregiver[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [busy, setBusy] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<Caregiver | null>(null)

  const loadBookings = useCallback(async () => {
    const result = await request<{ bookings: Booking[] }>('/bookings', token)
    setBookings(result.bookings)
  }, [token])
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void loadBookings().catch((caught) => setError(messageOf(caught)))
  }, [loadBookings])

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const values = new FormData(event.currentTarget)
    const dateTime = String(values.get('dateTime'))
    const params = new URLSearchParams({
      city: String(values.get('city')),
      date: new Date(dateTime).toISOString(),
      durationHours: String(values.get('durationHours')),
      skills: String(values.get('skills')),
    })
    try {
      const result = await request<{ caregivers: Caregiver[] }>(`/caregivers?${params}`)
      setCaregivers(result.caregivers)
      setSearched(true)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }

  async function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    const values = new FormData(event.currentTarget)
    try {
      await request('/bookings', token, {
        method: 'POST',
        body: JSON.stringify({
          caregiverId: selected.id,
          city: selected.city,
          careNeeds: String(values.get('careNeeds')).split(',').map((item) => item.trim()).filter(Boolean),
          scheduledAt: new Date(String(values.get('scheduledAt'))).toISOString(),
          durationHours: Number(values.get('durationHours')),
          address: values.get('address'),
        }),
      })
      setSelected(null)
      onNotice('Your care request has been sent to the caregiver.')
      await loadBookings()
    } catch (caught) {
      setError(messageOf(caught))
    }
  }

  async function cancel(bookingId: string) {
    try {
      await request(`/bookings/${bookingId}/status`, token, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) })
      await loadBookings()
    } catch (caught) {
      setError(messageOf(caught))
    }
  }

  return (
    <>
      <section className="search-panel">
        <div className="section-heading">
          <div><p className="eyebrow">PERSONALIZED MATCHING</p><h2>Who can we help you find?</h2></div>
          <span className="soft-icon">⌕</span>
        </div>
        <form className="search-form" onSubmit={search}>
          <label>City<input name="city" defaultValue={user.city} required /></label>
          <label>When<input name="dateTime" type="datetime-local" required min={localDateMin()} /></label>
          <label>Hours<select name="durationHours" defaultValue="2">{[2, 3, 4, 6, 8].map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>Care needs<input name="skills" placeholder="Mobility support, dementia care" /></label>
          <button className="primary-button" disabled={busy}>{busy ? 'Searching…' : 'Find care'} <span>→</span></button>
        </form>
        {error && <p className="error-message">{error}</p>}
      </section>
      {searched && <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">YOUR MATCHES</p><h2>{caregivers.length ? `${caregivers.length} care professionals` : 'No matches just yet'}</h2></div></div>
        {caregivers.length ? <div className="caregiver-grid">{caregivers.map((caregiver) =>
          <article className="caregiver-card" key={caregiver.id}>
            <div className="caregiver-card-top"><span className="caregiver-avatar">{caregiver.name.slice(0, 1)}</span><span className="match-badge">{caregiver.matchScore}% match</span></div>
            <h3>{caregiver.name}</h3><p className="muted">{caregiver.caregiverProfile.experienceYears} years’ experience · {caregiver.city}</p>
            <p className="bio">{caregiver.caregiverProfile.bio || 'A compassionate professional ready to provide thoughtful support.'}</p>
            <div className="skill-list">{caregiver.caregiverProfile.skills.map((skill) => <span key={skill}>{skill}</span>)}</div>
            <div className="card-bottom"><span><strong>${caregiver.caregiverProfile.hourlyRate}</strong> / hour</span><button className="secondary-button" onClick={() => setSelected(caregiver)}>Request care</button></div>
          </article>)}</div> : <p className="empty-state">Try another date or broaden the care needs you entered.</p>}
      </section>}
      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">YOUR CARE</p><h2>Upcoming and past bookings</h2></div></div>
        <BookingList bookings={bookings} onCancel={cancel} />
      </section>
      {selected && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}>
        <form className="booking-modal form-stack" onSubmit={book}>
          <button type="button" className="modal-close" onClick={() => setSelected(null)} aria-label="Close">×</button>
          <p className="eyebrow">CARE REQUEST</p><h2>Book {selected.name}</h2>
          <label>Appointment<input name="scheduledAt" type="datetime-local" required min={localDateMin()} /></label>
          <label>Duration<select name="durationHours" defaultValue="2">{[2, 3, 4, 6, 8].map((n) => <option key={n} value={n}>{n} hours</option>)}</select></label>
          <label>Care needs<input name="careNeeds" defaultValue={selected.caregiverProfile.skills[0] ?? ''} required /></label>
          <label>Service address<textarea name="address" required minLength={5} rows={2} placeholder="Street address and unit" /></label>
          <button className="primary-button wide">Send booking request <span>→</span></button>
        </form>
      </div>}
    </>
  )
}

function CaregiverDashboard({ token, onNotice }: { token: string; onNotice: (message: string) => void }) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    void request<{ bookings: Booking[] }>('/bookings', token)
      .then((result) => setBookings(result.bookings))
      .catch((caught) => setError(messageOf(caught)))
  }, [token])

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    try {
      await request('/caregivers/profile', token, {
        method: 'PUT',
        body: JSON.stringify({
          bio: values.get('bio'),
          experienceYears: Number(values.get('experienceYears')),
          skills: String(values.get('skills')).split(',').map((skill) => skill.trim()).filter(Boolean),
          hourlyRate: Number(values.get('hourlyRate')),
          timezone: String(values.get('timezone')),
          availability: Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '17:00' })),
        }),
      })
      setSaved(true)
      onNotice('Your profile and weekly availability are now live.')
    } catch (caught) {
      setError(messageOf(caught))
    }
  }

  async function changeStatus(id: string, status: string) {
    try {
      await request(`/bookings/${id}/status`, token, { method: 'PATCH', body: JSON.stringify({ status }) })
      setBookings((current) => current.map((booking) => booking._id === id ? { ...booking, status } : booking))
      onNotice(`Booking ${status}.`)
    } catch (caught) {
      setError(messageOf(caught))
    }
  }

  return (
    <div className="dashboard-columns">
      <section className="panel">
        <p className="eyebrow">YOUR PROFILE</p><h2>Set up your care profile</h2>
        <p className="muted panel-intro">Tell families about your experience and when you’re available. We’ll show your profile to matching patients.</p>
        <form className="form-stack" onSubmit={saveProfile}>
          <label>About you<textarea name="bio" rows={3} maxLength={800} placeholder="Share your approach to care…" required /></label>
          <div className="two-fields">
            <label>Years of experience<input name="experienceYears" type="number" min="0" max="60" defaultValue="2" required /></label>
            <label>Hourly rate ($)<input name="hourlyRate" type="number" min="1" defaultValue="30" required /></label>
          </div>
          <label>Skills, separated by commas<input name="skills" defaultValue="Companionship, Mobility support" required /></label>
          <label>Caregiver timezone<input name="timezone" defaultValue="Asia/Singapore" required /></label>
          <div className="availability-note"><span>◷</span><span><strong>Weekly availability</strong><br />Set to 9:00 AM–5:00 PM, every day</span></div>
          {error && <p className="error-message">{error}</p>}
          {saved && <p className="success-message">Profile saved and visible to patients.</p>}
          <button className="primary-button">Save profile <span>→</span></button>
        </form>
      </section>
      <section className="section-block compact-block">
        <p className="eyebrow">BOOKING REQUESTS</p><h2>Care requests</h2>
        {error && <p className="error-message">{error}</p>}
        <BookingList bookings={bookings} caregiverView onStatus={changeStatus} />
      </section>
    </div>
  )
}

function BookingList({ bookings, onCancel, caregiverView, onStatus }: {
  bookings: Booking[]
  onCancel?: (id: string) => void
  caregiverView?: boolean
  onStatus?: (id: string, status: string) => void
}) {
  if (!bookings.length) return <p className="empty-state">Nothing here yet. New care requests will appear here.</p>
  return <div className="booking-list">{bookings.map((booking) =>
    <article className="booking-row" key={booking._id}>
      <div className="booking-date"><strong>{new Date(booking.scheduledAt).toLocaleDateString('en', { day: '2-digit' })}</strong><span>{new Date(booking.scheduledAt).toLocaleDateString('en', { month: 'short' })}</span></div>
      <div className="booking-details"><strong>{caregiverView ? booking.patient.name : booking.caregiver.name}</strong><span>{new Date(booking.scheduledAt).toLocaleString('en', { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · {booking.durationHours} hours</span><small>{booking.careNeeds.join(' · ')}</small></div>
      <span className={`status status-${booking.status}`}>{booking.status}</span>
      {caregiverView && booking.status === 'pending' && <div className="row-actions"><button onClick={() => onStatus?.(booking._id, 'accepted')}>Accept</button><button onClick={() => onStatus?.(booking._id, 'rejected')}>Decline</button></div>}
      {caregiverView && booking.status === 'accepted' && <button className="secondary-button small-button" onClick={() => onStatus?.(booking._id, 'completed')}>Complete</button>}
      {!caregiverView && booking.status === 'pending' && onCancel && <button className="text-button" onClick={() => onCancel(booking._id)}>Cancel</button>}
    </article>)}</div>
}

function AdminDashboard({ token }: { token: string }) {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [caregivers, setCaregivers] = useState<ManagedCaregiver[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    void Promise.all([
      request<Summary>('/admin/summary', token),
      request<{ users: ManagedCaregiver[] }>('/admin/users?role=caregiver&limit=50', token),
    ]).then(([metrics, result]) => {
      setSummary(metrics)
      setCaregivers(result.users)
    }).catch((caught) => setError(messageOf(caught)))
  }, [token])
  if (error) return <p className="error-message">{error}</p>
  if (!summary) return <p className="muted">Loading operations data…</p>
  async function setCaregiverStatus(id: string, status: string) {
    try {
      await request(`/admin/caregivers/${id}/status`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setCaregivers((current) => current.map((caregiver) => caregiver.id === id
        ? { ...caregiver, caregiverProfile: { ...caregiver.caregiverProfile, status } }
        : caregiver))
    } catch (caught) {
      setError(messageOf(caught))
    }
  }
  const metrics = [
    { label: 'Patients', value: summary.patients, icon: '♡' },
    { label: 'Caregivers', value: summary.caregivers, icon: '✳' },
    { label: 'Total bookings', value: summary.bookings, icon: '▤' },
    { label: 'Platform revenue', value: `$${summary.revenue.toFixed(2)}`, icon: '$' },
    { label: 'Transactions', value: summary.transactions, icon: '↗' },
    { label: 'Failed jobs', value: summary.failedJobs, icon: '!' },
  ]
  return <>
    <section className="metric-grid">{metrics.map((metric) => <article className="metric-card" key={metric.label}><span>{metric.icon}</span><p>{metric.label}</p><strong>{metric.value}</strong></article>)}</section>
    <section className="panel transactions-panel"><p className="eyebrow">PAYMENTS</p><h2>Recent transactions</h2>
      {summary.recentTransactions.length ? summary.recentTransactions.map((transaction) => <div className="transaction-row" key={transaction._id}><span>Payout to {transaction.caregiver.name}</span><strong>${transaction.amount.toFixed(2)}</strong></div>) : <p className="empty-state">Completed bookings will appear here.</p>}
    </section>
    <section className="panel transactions-panel"><p className="eyebrow">PEOPLE</p><h2>Caregiver accounts</h2>
      {caregivers.length ? caregivers.map((caregiver) => <div className="transaction-row" key={caregiver.id}>
        <span><strong>{caregiver.name}</strong><br /><small>{caregiver.city} · {caregiver.caregiverProfile.status}</small></span>
        {caregiver.caregiverProfile.status === 'active'
          ? <button className="text-button" onClick={() => void setCaregiverStatus(caregiver.id, 'inactive')}>Pause profile</button>
          : <button className="secondary-button small-button" onClick={() => void setCaregiverStatus(caregiver.id, 'active')}>Approve</button>}
      </div>) : <p className="empty-state">Caregiver registrations will appear here.</p>}
    </section>
    {summary.failedJobs > 0 && <p className="error-message">There are {summary.failedJobs} failed background jobs to investigate.</p>}
  </>
}

async function request<T = unknown>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  })
  const result = await response.json() as T & { error?: string }
  if (!response.ok) throw new Error(result.error ?? 'Request failed')
  return result
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function localDateMin(): string {
  const date = new Date(Date.now() + 60 * 60 * 1000)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

export default App
