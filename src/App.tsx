import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Anchor, Bell, CircleAlert, CircleCheck, CloudOff, Languages, LifeBuoy, LogOut, MapPin, Menu, Navigation, RefreshCw, Settings, Ship, UserRound, Users, Wallet, Wifi, X } from 'lucide-react'
import { LanguageProvider, useLanguage } from './i18n'
import { supabase } from './lib/supabase'
import './App.css'

type Role = 'fisherman' | 'owner' | 'family' | 'admin'
type Boat = { id: string; name: string; registration: string; status: 'Active' | 'Review' | 'Inactive' | 'Suspended'; owner: string; fishermen: number | null; lat?: number; lng?: number; updated: string | null }
type Alert = { id: string; boat: string; fisherman: string; status: 'Server confirmed' | 'Pending delivery'; lat?: number; lng?: number; time: string }
type AppNotification = { id: string; title: string; text: string; time: string; read: boolean }
type AppSession = { role: Role; name: string; language: 'en' | 'so' }
type LatestBoatLocation = { boat_id: string; latitude: number; longitude: number; recorded_at: string }
type RemoteBoat = { id: string; name: string; registration_number: string; status: 'active' | 'review' | 'inactive' | 'suspended' }

const bosasoCoordinates = { latitude: 11.2842, longitude: 49.1816 }

const demoBoats: Boat[] = [
  { id: 'b1', name: 'Badhiye 01', registration: 'PL-1084', status: 'Active', owner: 'Hassan Ali', fishermen: 4, lat: 11.967, lng: 50.756, updated: new Date(Date.now() - 8 * 60000).toISOString() },
  { id: 'b2', name: 'Ifiye', registration: 'PL-2219', status: 'Active', owner: 'Maryan Yusuf', fishermen: 3, lat: 11.285, lng: 49.183, updated: new Date(Date.now() - 95 * 60000).toISOString() },
]

const roleLabels: Record<Role, string> = { fisherman: 'Fisherman', owner: 'Boat Owner', family: 'Family Member', admin: 'Administrator' }

function isRole(value: unknown): value is Role {
  return value === 'fisherman' || value === 'owner' || value === 'family' || value === 'admin'
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase()
}

function isValidEmail(value: string) {
  if (value.length > 254) return false
  const [localPart, domain, ...extra] = value.split('@')
  if (!localPart || !domain || extra.length || localPart.length > 64) return false
  if (!/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(localPart) || localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) return false
  const labels = domain.split('.')
  return labels.length >= 2 && labels.every(label =>
    label.length > 0 && label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
  ) && labels[labels.length - 1].length >= 2
}

function isStrongPassword(value: string) {
  return value.length >= 12 && value.length <= 128 &&
    /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9\s]/.test(value)
}

function readStored<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback } catch { return fallback }
}

function saveStored(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
  window.dispatchEvent(new Event('fbsa-data-change'))
}

function addNotification(title: string, text: string) {
  const notifications = readStored<AppNotification[]>('fbsa_notifications', [])
  notifications.unshift({ id: crypto.randomUUID(), title, text, time: new Date().toISOString(), read: false })
  saveStored('fbsa_notifications', notifications)
}

function statusFor(updated: string | null) {
  if (!updated) return { label: 'Unavailable', className: 'danger' }
  const minutes = (Date.now() - new Date(updated).getTime()) / 60000
  return minutes < 20 ? { label: 'Current', className: 'success' } : minutes < 180 ? { label: 'Outdated', className: 'warning' } : { label: 'Unavailable', className: 'danger' }
}

function timeAgo(value: string, t: (text: string) => string = text => text) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000))
  if (minutes < 1) return t('Just now')
  if (minutes < 60) return t(`${minutes} min ago`)
  return t(`${Math.floor(minutes / 60)} hr ago`)
}

function useDismissable(open: boolean, setOpen: Dispatch<SetStateAction<boolean>>) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) setOpen(false)
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [open, setOpen])
  return ref
}

function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { language, setLanguage, t } = useLanguage()
  const [role, setRole] = useState<Role>('fisherman')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset' | 'update'>('signin')
  const [notice, setNotice] = useState(() => {
    const state = location.state as { authError?: string } | null
    return state?.authError || ''
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (location.state) {
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') {
        setNotice('')
        setMode('update')
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  async function enter(event: React.FormEvent) {
    event.preventDefault()
    setNotice('')
    setSubmitting(true)
    try {
      if (mode === 'update') {
        if (!isStrongPassword(password)) throw new Error(t('Use a 12-128 character password with uppercase, lowercase, a number, and a symbol.'))
        if (!supabase) throw new Error(t('Password reset requires the hosted authentication service.'))
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) throw signOutError
        setPassword('')
        setNotice(t('Password updated. Sign in with your new password.'))
        setMode('signin')
        return
      }
      const normalizedEmail = normalizeEmail(email)
      if (!isValidEmail(normalizedEmail)) throw new Error(t('Enter a valid email address.'))
      if (mode === 'reset') {
        if (supabase) {
          const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo: `${window.location.origin}/login` })
          if (error) throw error
          setNotice(t('If an account exists for this address, a reset link has been sent.'))
        } else {
          setNotice(t('Password reset email requires the hosted authentication service.'))
        }
        return
      }

      if (mode === 'signup') {
        const normalizedName = name.trim()
        if (normalizedName.length < 2 || normalizedName.length > 80 || Array.from(normalizedName).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
          throw new Error(t('Enter a name between 2 and 80 characters.'))
        }
        if (!isStrongPassword(password)) throw new Error(t('Use a 12-128 character password with uppercase, lowercase, a number, and a symbol.'))
        if (supabase) {
          const { data, error } = await supabase.auth.signUp({
            email: normalizedEmail,
            password,
            options: { data: { full_name: normalizedName, role } },
          })
          if (error) throw error
          if (!data.session) {
            setPassword('')
            setNotice(t('Account created. Check your email to verify it, then sign in.'))
            setMode('signin')
            return
          }
        } else {
          const accounts = readStored<Array<{email: string; name: string; role: Role}>>('fbsa_demo_accounts', [])
          if (accounts.some(account => normalizeEmail(account.email) === normalizedEmail)) {
            throw new Error(t('An account with this email is already saved on this device.'))
          }
          accounts.push({ email: normalizedEmail, name: normalizedName, role })
          saveStored('fbsa_demo_accounts', accounts)
        }
      } else if (supabase) {
        if (!password) throw new Error(t('Enter your password.'))
        const { data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password })
        if (error) throw error
        const { data: profile, error: profileError } = await supabase.from('profiles').select('role,full_name,status').eq('id', data.user.id).single()
        if (profileError || !isRole(profile?.role) || profile.status !== 'active') {
          const reason = profileError?.message || t('This account is not active or has no valid role.')
          const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
          throw new Error(signOutError ? `${reason} ${t('Could not clear the rejected session')}: ${signOutError.message}` : reason)
        }
        const accountRole = profile.role
        const accountName = profile.full_name || name.trim() || roleLabels[accountRole]
        saveStored('fbsa_session', { role: accountRole, name: accountName, language })
        navigate('/dashboard')
        return
      } else if (!password) {
        throw new Error(t('Enter your password.'))
      }

      const session = { role, name: name.trim() || roleLabels[role], language }
      saveStored('fbsa_session', session)
      navigate('/dashboard')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t('Unable to complete that request.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand">
        <div className="brand-mark"><Ship size={30} /></div>
        <div><h1>Badbaado</h1><p>Fishing Boat Safety Network</p></div>
        <div className="login-brand-copy">
          <span className="live-pill"><span /> {t('OFFICIAL SAFETY CONSOLE')}</span>
          <h2>{t('Know where your crew is.')}<br />{t('Act before help is far away.')}</h2>
          <p>{t('Location sharing, emergency alerts, and fleet status in one clear operational view.')}</p>
        </div>
      </section>
      <form className="login-card" onSubmit={enter}>
        <div className="login-heading">
          <span className="eyebrow">{t('SECURE WORKSPACE')}</span>
          <h2>{t(mode === 'signup' ? 'Create account' : mode === 'reset' || mode === 'update' ? 'Reset password' : 'Enter the safety network')}</h2>
          <p>{t(mode === 'signup' ? 'Create a local demo account or register with the configured service.' : mode === 'reset' ? 'We will send a password reset link if the account is registered.' : mode === 'update' ? 'Choose a new strong password for your account.' : supabase ? 'Sign in with your registered email and password. Your account role is assigned by the service.' : 'Demo sign-in does not verify credentials. Choose a role to preview the local workspace.')}</p>
        </div>
        {mode === 'signup' && <label>{t('Full name')}<input value={name} onChange={e => setName(e.target.value)} placeholder={t('Enter your name')} autoComplete="name" minLength={2} maxLength={80} required /></label>}
        {mode !== 'update' && <label>{t('Email address')}<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" maxLength={254} required />{mode === 'signup' && <small className="form-hint">{t('Use a valid email address (Gmail or another provider).')}</small>}</label>}
        {mode === 'signup' || (mode === 'signin' && !supabase) ? <div className="role-picker-area"><div className="role-label">{t('Account role')}</div>
        <div className="role-picker">
          {(Object.keys(roleLabels) as Role[]).filter(key => key !== 'admin').map(key => (
            <button type="button" key={key} className={role === key ? 'role-option active' : 'role-option'} aria-pressed={role === key} onClick={() => setRole(key)}>
              {key === 'fisherman' ? <Anchor size={18}/> : key === 'owner' ? <Ship size={18}/> : key === 'family' ? <Users size={18}/> : <Settings size={18}/>}
              <span>{t(roleLabels[key])}</span>
            </button>
          ))}
        </div></div> : null}
        {mode !== 'reset' && <label>{t(mode === 'update' ? 'New password' : 'Password')}<input type="password" autoComplete={mode === 'signup' || mode === 'update' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} placeholder={t('Enter password')} minLength={mode === 'signup' || mode === 'update' ? 12 : undefined} maxLength={128} required />{(mode === 'signup' || mode === 'update') && <small className="form-hint">{t('Use a 12-128 character password with uppercase, lowercase, a number, and a symbol.')}</small>}</label>}
        <button className="primary full" type="submit" disabled={submitting}>{submitting ? t('Please wait...') : t(mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : mode === 'update' ? 'Update password' : 'Sign in')} <span>→</span></button>
        {notice && <p className="form-notice" role="status">{notice}</p>}
        <div className="login-footer">
          <button type="button" onClick={() => setLanguage(language === 'en' ? 'so' : 'en')}><Languages size={16} /> {language === 'en' ? t('Somali') : t('English')}</button>
          {mode === 'signin' && <button type="button" onClick={() => { setNotice(''); setMode('reset') }}>{t('Forgot password?')}</button>}
          {(mode === 'signup' || mode === 'reset') && <button type="button" onClick={() => { setNotice(''); setMode('signin') }}>{t('Back to sign in')}</button>}
        </div>
        {mode === 'signin' && <button type="button" className="create-account-link" onClick={() => { setNotice(''); setRole('fisherman'); setMode('signup') }}>{t('Create account')}</button>}
        <div className="demo-note"><CircleCheck size={16}/><div><strong>{t('Local demo workspace')}</strong><p>{t('Full interface interactions are saved on this device. Hosted authentication requires Supabase credentials.')}{!supabase && t(' Demo mode does not authenticate users or store passwords.')}</p></div></div>
      </form>
    </main>
  )
}

function Shell() {
  const navigate = useNavigate()
  const { language, setLanguage, t } = useLanguage()
  const [session, setSession] = useState<AppSession | null>(() => {
    if (supabase) return null
    const stored = readStored<AppSession | null>('fbsa_session', null)
    return stored && isRole(stored.role) && stored.role !== 'admin' && typeof stored.name === 'string'
      ? stored
      : null
  })
  const [authChecking, setAuthChecking] = useState(Boolean(supabase))
  const [menuOpen, setMenuOpen] = useState(false)
  const [networkOpen, setNetworkOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  const [unreadCount, setUnreadCount] = useState(() => readStored<AppNotification[]>('fbsa_notifications', []).filter(item => !item.read).length)
  const networkRef = useDismissable(networkOpen, setNetworkOpen)
  const authClient = supabase
  useEffect(() => {
    if (!authClient) return
    let active = true
    const clearSession = () => {
      localStorage.removeItem('fbsa_session')
      if (active) setSession(null)
    }
    const validateSession = async () => {
      try {
        const { data: { session: authSession }, error: sessionError } = await authClient.auth.getSession()
        if (sessionError) throw sessionError
        if (!authSession) {
          clearSession()
          return
        }
        const { data: profile, error: profileError } = await authClient
          .from('profiles')
          .select('role,full_name,status')
          .eq('id', authSession.user.id)
          .single()
        if (profileError) throw profileError
        if (!isRole(profile.role) || profile.status !== 'active') throw new Error(t('This account is not active or has no valid role.'))
        const verifiedSession: AppSession = {
          role: profile.role,
          name: profile.full_name || authSession.user.email || roleLabels[profile.role],
          language,
        }
        saveStored('fbsa_session', verifiedSession)
        if (active) setSession(verifiedSession)
      } catch (error) {
        clearSession()
        let message = error instanceof Error ? error.message : t('Unable to verify your account.')
        const { error: signOutError } = await authClient.auth.signOut({ scope: 'local' })
        if (signOutError) message += ` ${t('Could not clear the rejected session')}: ${signOutError.message}`
        if (active) navigate('/login', { replace: true, state: { authError: message } })
      } finally {
        if (active) setAuthChecking(false)
      }
    }
    void validateSession()
    const { data: { subscription } } = authClient.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        clearSession()
        if (active) setAuthChecking(false)
      }
    })
    const refresh = () => {
      setOnline(navigator.onLine)
      setUnreadCount(readStored<AppNotification[]>('fbsa_notifications', []).filter(item => !item.read).length)
    }
    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    window.addEventListener('fbsa-data-change', refresh)
    return () => {
      active = false
      subscription.unsubscribe()
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
      window.removeEventListener('fbsa-data-change', refresh)
    }
  }, [authClient, language, navigate, t])
  if (authChecking) return <main className="login-page"><p role="status">{t('Verifying your secure session...')}</p></main>
  if (!session) return <Navigate to="/login" replace />

  async function logout() {
    setLogoutError('')
    if (supabase) {
      const { error } = await supabase.auth.signOut()
      if (error) {
        setLogoutError(error.message)
        return
      }
    }
    localStorage.removeItem('fbsa_session')
    navigate('/login')
  }

  const nav = session.role === 'admin'
    ? [{ to: '/dashboard', label: t('Command overview'), icon: Ship }, { to: '/boats', label: t('Boat registry'), icon: Ship }, { to: '/users', label: t('User management'), icon: Users }, { to: '/payments', label: t('Subscriptions'), icon: Wallet }]
    : [{ to: '/dashboard', label: t('Safety overview'), icon: Navigation }, { to: '/boats', label: t(session.role === 'owner' ? 'My fleet' : 'My boats'), icon: Ship }, { to: '/alerts', label: t('Emergency alerts'), icon: LifeBuoy }, { to: '/notifications', label: t('Notifications'), icon: Bell }, { to: '/profile', label: t('Profile & account'), icon: UserRound }]

  return (
    <div className="app-shell">
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
        <div className="brand"><div className="brand-mark"><Ship size={24} /></div><div><strong>Badbaado</strong><span>{t('Safety System')}</span></div><button aria-label={t('Close menu')} className="icon-button close-menu" onClick={() => setMenuOpen(false)}><X /></button></div>
        <nav>{nav.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} onClick={() => setMenuOpen(false)}><Icon size={19} /><span>{label}</span></NavLink>)}</nav>
        <div className="sidebar-bottom">
          <button onClick={() => { setLanguage(language === 'en' ? 'so' : 'en'); setMenuOpen(false) }}><Languages size={18} /><span>{language === 'en' ? t('English / Somali') : t('Somali / English')}</span></button>
          <button onClick={logout}><LogOut size={18} /><span>{t('Sign out')}</span></button>
        </div>
      </aside>
      {menuOpen && <button className="backdrop" aria-label={t('Close menu')} onClick={() => setMenuOpen(false)} />}
      <section className="main-area">
        <header className="topbar">
          <button aria-label={t('Open menu')} aria-expanded={menuOpen} className="icon-button menu-button" onClick={() => setMenuOpen(!menuOpen)}><Menu /></button>
          <div className="topbar-title"><span>{t('Bosaso, Bari, Somalia')}</span><small>{new Date().toLocaleDateString(language === 'so' ? 'so-SO' : 'en-US', { weekday:'long', day:'numeric', month:'long' })}</small></div>
          <div className="topbar-actions"><div className="network-control" ref={networkRef}><button aria-label={t('Network status')} title={t('Network status')} aria-expanded={networkOpen} aria-controls="network-status-popover" className="icon-button" onClick={() => setNetworkOpen(!networkOpen)}>{online ? <Wifi size={19} /> : <CloudOff size={19} />}</button>{networkOpen && <div className="network-popover" id="network-status-popover"><strong>{t('Network status')}</strong><span><i className={online ? 'status-dot online' : 'status-dot'} /> {online ? t('Connected') : t('Offline')}</span><small>{online ? t('Internet is available on this device.') : t('New locations and SOS alerts will remain on this device until connection returns.')}</small></div>}</div><button aria-label={t('View notifications')} title={t('View notifications')} className="icon-button notification" onClick={() => navigate('/notifications')}><span className={unreadCount ? 'dot' : 'dot hidden'} /><CircleAlert size={19} /></button><button aria-label={t('Profile & account')} title={t('Profile & account')} className="avatar" onClick={() => navigate('/profile')}>{session.name.slice(0, 1).toUpperCase()}</button></div>
        </header>
        {logoutError && <p className="form-error" role="alert">{t('Could not sign out')}: {logoutError}</p>}
        <main className="content"><Routes>
          <Route path="/dashboard" element={<Dashboard role={session.role} name={session.name} />} />
          <Route path="/boats" element={<BoatsPage role={session.role} />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/users" element={session.role === 'admin' ? <AdminUsers /> : <Navigate to="/dashboard" replace />} />
          <Route path="/payments" element={session.role === 'admin' ? <PaymentsPage /> : <Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes></main>
      </section>
    </div>
  )
}

function Dashboard({ role, name }: { role: Role; name: string }) {
  const { t } = useLanguage()
  const [boats, setBoats] = useState<Boat[]>(() => supabase ? [] : readStored<Boat[]>('fbsa_boats', demoBoats))
  const [locationsFromServer, setLocationsFromServer] = useState(false)
  const [refreshingLocations, setRefreshingLocations] = useState(() => Boolean(supabase))
  const [locationRefreshMessage, setLocationRefreshMessage] = useState('')
  const [locationRefreshError, setLocationRefreshError] = useState(false)
  const [alerts, setAlerts] = useState<Alert[]>(() => readStored<Alert[]>('fbsa_alerts', []))
  const [sosOpen, setSosOpen] = useState(false)
  const [period, setPeriod] = useState<'Today' | 'Last 7 days' | 'Last 30 days'>('Today')
  const [periodOpen, setPeriodOpen] = useState(false)
  const periodRef = useDismissable(periodOpen, setPeriodOpen)
  const [selectedBoat, setSelectedBoat] = useState<Boat | null>(null)
  const [gpsStatus, setGpsStatus] = useState('Not shared')
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [weather, setWeather] = useState<{ temperature: number; wind: number; direction: number; rain: number } | null>(null)
  const [weatherState, setWeatherState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [weatherRetry, setWeatherRetry] = useState(0)

  const refreshBoatLocations = useCallback(async () => {
    const client = supabase
    if (!client) {
      setLocationRefreshMessage(t('Server location refresh needs a configured account. Local sample locations are not live data.'))
      setLocationRefreshError(true)
      setRefreshingLocations(false)
      return
    }

    try {
      const { data: { session }, error: sessionError } = await client.auth.getSession()
      if (sessionError) throw sessionError
      if (!session) throw new Error(t('Sign in to refresh server locations.'))

      setLocationRefreshMessage('')
      setLocationRefreshError(false)
      const { data: remoteBoats, error: boatsError } = await client
        .from('boats')
        .select('id,name,registration_number,status')
        .order('name')
      if (boatsError) throw boatsError

      const { data: locationRows, error: locationsError } = await client.rpc('get_latest_boat_locations')
      if (locationsError) throw locationsError

      const latestByBoat = new Map<string, LatestBoatLocation>()
      for (const locationRow of (locationRows || []) as LatestBoatLocation[]) {
        latestByBoat.set(locationRow.boat_id, locationRow)
      }

      const refreshedBoats: Boat[] = ((remoteBoats || []) as RemoteBoat[]).map(boat => {
        const latestLocation = latestByBoat.get(boat.id)
        const status: Boat['status'] = boat.status === 'active'
          ? 'Active'
          : boat.status === 'inactive'
            ? 'Inactive'
            : boat.status === 'suspended'
              ? 'Suspended'
              : 'Review'
        return {
          id: boat.id,
          name: boat.name,
          registration: boat.registration_number,
          status,
          owner: t('Boat Owner'),
          fishermen: null,
          lat: latestLocation?.latitude,
          lng: latestLocation?.longitude,
          updated: latestLocation?.recorded_at || null,
        }
      })
      setBoats(refreshedBoats)
      setLocationsFromServer(true)
      setLocationRefreshMessage(refreshedBoats.length
        ? t('Server boat locations refreshed. Positions are from the latest confirmed GPS reports.')
        : t('No boats are available for this account yet.'))
    } catch (error) {
      setLocationRefreshError(true)
      setLocationRefreshMessage(`${t('Could not refresh boat locations')}: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setRefreshingLocations(false)
    }
  }, [t])

  useEffect(() => {
    if (supabase) void Promise.resolve().then(refreshBoatLocations)
  }, [refreshBoatLocations])

  useEffect(() => {
    const refreshAlerts = () => setAlerts(readStored<Alert[]>('fbsa_alerts', []))
    window.addEventListener('fbsa-data-change', refreshAlerts)
    const updateConnection = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    const controller = new AbortController()
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${bosasoCoordinates.latitude}&longitude=${bosasoCoordinates.longitude}&current=temperature_2m,wind_speed_10m,wind_direction_10m,rain&timezone=auto`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Weather unavailable')
        return response.json()
      })
      .then(data => {
        const current = data.current
        setWeather({ temperature: current.temperature_2m, wind: current.wind_speed_10m, direction: current.wind_direction_10m, rain: current.rain })
        setWeatherState('ready')
      })
      .catch(() => setWeatherState('unavailable'))
    return () => {
      controller.abort()
      window.removeEventListener('fbsa-data-change', refreshAlerts)
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
    }
  }, [refreshBoatLocations, weatherRetry])

  async function shareLocation() {
    setSyncing(true)
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 }))
      const coordinates = { lat: position.coords.latitude, lng: position.coords.longitude }
      setLocation(coordinates)
      const queue = readStored<unknown[]>('fbsa_location_queue', [])
      queue.push({ ...coordinates, recordedAt: new Date().toISOString(), syncStatus: 'pending' })
      saveStored('fbsa_location_queue', queue)
      setGpsStatus(navigator.onLine ? t('Online · Awaiting server sync') : t('Offline · Saved locally'))
      addNotification('GPS reading saved', 'No location was uploaded. The latest GPS reading is stored only on this device.')
    } catch {
      setGpsStatus(t('Permission unavailable'))
    } finally { setSyncing(false) }
  }

  if (role === 'admin') return <AdminDashboard />
  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">{t('SAFETY OVERVIEW')}</span><h1>{role === 'family' ? t('Family safety view') : role === 'owner' ? t('Boat owner dashboard') : t('Good morning, ') + name}</h1></div><div className="period-picker" ref={periodRef}><button className="outline" aria-expanded={periodOpen} aria-controls="dashboard-period-menu" onClick={() => setPeriodOpen(!periodOpen)}>{t(period)} <span>⌄</span></button>{periodOpen && <div className="period-menu" id="dashboard-period-menu" role="menu"><strong>{t('Select a time period')}</strong>{(['Today','Last 7 days','Last 30 days'] as const).map(item => <button key={item} role="menuitem" className={period === item ? 'selected' : ''} onClick={() => { setPeriod(item); setPeriodOpen(false) }}>{t(item)}</button>)}</div>}</div></div>
      {role === 'fisherman' && <button className="sos-banner" onClick={() => setSosOpen(true)}><span className="sos-icon"><LifeBuoy /></span><span><strong>{t('SOS Emergency')}</strong><small>{t('Tap to send an emergency alert')}</small></span><b>{t('ACTIVATE')}</b></button>}
      <section className="operational-strip">
        <div><span className="strip-icon"><Navigation /></span><div><small>{t('BARI COAST, SOMALIA')}</small><strong>{role === 'family' ? t('Family location view') : t('Bosaso · Qandala · Caluula')}</strong></div></div>
        <div><span className={online ? 'status-dot online' : 'status-dot'} /><div><small>{t('NETWORK')}</small><strong>{online ? t('Connected') : t('Offline')}</strong></div></div>
        <div><span className="status-dot weather-dot" /><div><small>{t('WEATHER')}</small><strong>{weatherState === 'ready' ? t('Live forecast') : weatherState === 'loading' ? t('Checking...') : t('Source unavailable')}</strong></div></div>
      </section>
      <div className="metric-grid">
        <Metric title={t(role === 'family' ? 'Linked fishermen' : 'Registered boats')} value={String(role === 'family' ? 1 : boats.length)} note={t(locationsFromServer ? 'Location data refreshed from the server' : 'Local demo records · not connected to a live fleet')} icon={<Ship />} />
        <Metric title={t('GPS status')} value={gpsStatus} note={location ? `${location.lat.toFixed(3)}, ${location.lng.toFixed(3)}` : t('No reading shared')} icon={<MapPin />} />
        <Metric title={t('Active alerts')} value={String(alerts.filter(a => a.status === 'Server confirmed').length)} note={t('All authorized')} icon={<CircleAlert />} />
      </div>
      <div className="dashboard-grid">
        <section className="card map-card"><div className="card-header"><div><h2>{t('Boat locations')}</h2><p>{t('Reported positions and their recorded timestamps')}</p></div><div className="map-header-actions"><span className={`badge ${locationsFromServer ? 'success' : 'warning'}`}>{t(locationsFromServer ? 'SERVER CONFIRMED' : supabase ? 'WAITING FOR SERVER' : 'LOCAL DEMO DATA')}</span><button className="outline refresh-locations" type="button" onClick={() => { setRefreshingLocations(true); void refreshBoatLocations() }} disabled={refreshingLocations}><RefreshCw size={14} className={refreshingLocations ? 'refreshing' : ''} />{t(refreshingLocations ? 'Refreshing locations...' : 'Refresh locations')}</button></div></div>{locationRefreshMessage && <p className={`location-refresh-message ${locationRefreshError ? 'error' : ''}`} role={locationRefreshError ? 'alert' : 'status'}>{locationRefreshMessage}</p>}
          <MapView boats={boats} onSelect={setSelectedBoat} />
        </section>
        <section className="card weather-card"><div className="card-header"><div><h2>{t('Weather & sea conditions')}</h2><p>{t('Bosaso, Bari coast')}</p></div>{weatherState === 'ready' && <span className="badge live"><Wifi size={11}/> {t('LIVE')}</span>}</div>
          {weatherState === 'ready' && weather ? <>
            <div className="weather-main"><div><span className="weather-icon">☀</span><strong>{Math.round(weather.temperature)}°</strong></div><p>{t('Local temperature · Open-Meteo')}</p></div>
            <div className="weather-grid"><div><span>{t('Wind')}</span><strong>{Math.round(weather.wind)} km/h · {weather.direction}°</strong></div><div><span>{t('Rain')}</span><strong>{weather.rain} mm</strong></div></div>
            <small className="source">{t('Open-Meteo · updated when this page loads')}</small>
          </> : <>
            <div className="weather-main unavailable"><div><CloudOff size={28}/></div><p>{weatherState === 'loading' ? t('Loading latest forecast...') : t('Weather service unavailable')}</p></div>
            <div className="weather-grid"><div><span>{t('Wind')}</span><strong>{t('Not available')}</strong></div><div><span>{t('Rain')}</span><strong>{t('Not available')}</strong></div></div>
            <small className="source">{t('No weather values are invented or displayed')}</small>
            {weatherState === 'unavailable' && <button className="weather-retry" onClick={() => { setWeatherState('loading'); setWeatherRetry(value => value + 1) }}>{t('Could not load forecast. Retry')}</button>}
          </>}
        </section>
      </div>
      {role === 'fisherman' && <section className="card gps-card"><div><h2>{t('Location sharing')}</h2><p>{location ? `${t('No location was uploaded. The latest GPS reading is stored only on this device.')} ${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}` : t('Share a GPS position when your device has location permission.')}</p>{gpsStatus !== 'Not shared' && <small className="gps-result">{gpsStatus}</small>}</div><button className="primary" onClick={shareLocation} disabled={syncing}>{syncing ? t('Reading GPS...') : t('Share current location')}</button></section>}
      {sosOpen && <SosModal onClose={() => setSosOpen(false)} />}
      {selectedBoat && <BoatDetailsModal boat={selectedBoat} onClose={() => setSelectedBoat(null)} />}
    </>
  )
}

function Metric({ title, value, note, icon }: { title: string; value: string; note: string; icon: React.ReactNode }) {
  return <article className="metric"><div className="metric-icon">{icon}</div><div><span>{title}</span><strong>{value}</strong><small>{note}</small></div></article>
}

function MapView({ boats, onSelect }: { boats: Boat[]; onSelect: (boat: Boat) => void }) {
  const { t } = useLanguage()
  const [activeBoat, setActiveBoat] = useState<Boat | null>(null)
  const mapUrl = activeBoat?.lat != null && activeBoat.lng != null
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${activeBoat.lng - 0.8}%2C${activeBoat.lat - 0.5}%2C${activeBoat.lng + 0.8}%2C${activeBoat.lat + 0.5}&layer=mapnik&marker=${activeBoat.lat}%2C${activeBoat.lng}`
    : 'https://www.openstreetmap.org/export/embed.html?bbox=48.7%2C10.8%2C51.1%2C12.3&layer=mapnik'
  return <div className="map map-fallback" aria-label={t('Map of registered boat locations')}>
    <iframe
      title={t('OpenStreetMap of Puntland coast')}
      src={mapUrl}
      loading="lazy"
    />
    <div className="map-legend">
      {boats.map(boat => {
        const state = statusFor(boat.updated)
        return <button key={boat.id} title={`${boat.name}: ${t(state.label)}`} onClick={() => { setActiveBoat(boat); onSelect(boat) }}><span className={'legend-dot ' + state.className} /><span><strong>{boat.name}</strong><small>{t(state.label)} · {boat.updated ? timeAgo(boat.updated, t) : t('No location reported')}</small></span></button>
      })}
    </div>
  </div>
}

function BoatDetailsModal({ boat, onClose }: { boat: Boat; onClose: () => void }) {
  const { t } = useLanguage()
  const locationStatus = statusFor(boat.updated)
  const hasLocation = boat.lat != null && boat.lng != null
  const externalUrl = hasLocation ? `https://www.openstreetmap.org/?mlat=${boat.lat}&mlon=${boat.lng}#map=10/${boat.lat}/${boat.lng}` : undefined
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="modal boat-details">
      <button aria-label={t('Close')} className="modal-close" onClick={onClose}><X /></button>
      <div className="modal-icon boat-modal-icon"><Ship /></div>
      <span className="eyebrow">{t('Boat details')}</span>
      <h2>{boat.name}</h2>
      <p>{boat.registration} · {boat.owner}</p>
      <div className="details-grid">
        <div><small>{t('Status')}</small><strong className={'badge ' + locationStatus.className}>{t(locationStatus.label)}</strong></div>
        <div><small>{t('Fishermen aboard')}</small><strong>{boat.fishermen ?? t('Unavailable')}</strong></div>
        <div><small>{t('Last update')}</small><strong>{boat.updated ? timeAgo(boat.updated, t) : t('No location reported')}</strong></div>
        <div><small>{t('GPS')}</small><strong>{hasLocation ? `${boat.lat?.toFixed(4)}, ${boat.lng?.toFixed(4)}` : t('GPS position unavailable')}</strong></div>
      </div>
      <p className="location-caution">{t(locationStatus.label === 'Current' ? 'Location is current based on its last reported timestamp.' : locationStatus.label === 'Unavailable' ? 'No location has been reported for this boat.' : 'Location is outdated. Do not treat this as live tracking.')}</p>
      {externalUrl && <a className="primary map-link" href={externalUrl} target="_blank" rel="noreferrer">{t('Open in OpenStreetMap')} ↗</a>}
    </section>
  </div>
}

function SosModal({ onClose }: { onClose: () => void }) {
  const { t } = useLanguage()
  const [step, setStep] = useState<'confirm' | 'result'>('confirm')
  const [result, setResult] = useState('')
  const [sending, setSending] = useState(false)
  async function send() {
    setSending(true)
    let coordinates: { lat?: number; lng?: number } = {}
    let hasGps = true
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 8000 }))
      coordinates = { lat: position.coords.latitude, lng: position.coords.longitude }
    } catch { hasGps = false }
    const record: Alert = { id: crypto.randomUUID(), boat: readStored<string>('fbsa_selected_boat', t('No boat linked')), fisherman: readStored<{name?:string}>('fbsa_session', {}).name || t('Current fisherman'), status: 'Pending delivery', ...coordinates, time: new Date().toISOString() }
    const alerts = readStored<Alert[]>('fbsa_alerts', [])
    alerts.unshift(record)
    saveStored('fbsa_alerts', alerts)
    const queue = readStored<Alert[]>('fbsa_sos_queue', [])
    queue.unshift(record)
    saveStored('fbsa_sos_queue', queue)
    addNotification('SOS alert queued', 'Server confirmation has not been received.')
    setResult(`${t(navigator.onLine ? 'Emergency queued. Awaiting server confirmation.' : 'SOS saved locally. It will synchronize when connectivity returns.')} ${hasGps ? '' : t('No location was uploaded. Permission was not granted or GPS is unavailable.')} ${t('If emergency danger is immediate, use available local emergency contacts as well.')}`)
    setStep('result')
    setSending(false)
  }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !sending) onClose() }}><section className="modal sos-modal"><button aria-label={t('Close')} className="modal-close" onClick={onClose}><X /></button>{step === 'confirm' ? <><div className="modal-icon"><LifeBuoy /></div><h2>{t('Send emergency SOS?')}</h2><p>{t('This stores an SOS request and attempts GPS capture. It is not delivered to contacts until a server confirms receipt.')}</p><p className="location-caution">{t('Server confirmation has not been received.')}</p><div className="modal-actions"><button className="outline" onClick={onClose}>{t('Cancel')}</button><button className="danger-button" disabled={sending} onClick={() => void send()}>{sending ? t('Reading GPS...') : t('Confirm SOS')}</button></div></> : <><div className="modal-icon"><LifeBuoy /></div><h2>{t('Emergency status')}</h2><p>{result}</p><button className="primary full" onClick={onClose}>{t('Close')}</button></>}</section></div>
}

function BoatsPage({ role }: { role: Role }) {
  const { t } = useLanguage()
  const [boats, setBoats] = useState(() => readStored<Boat[]>('fbsa_boats', demoBoats))
  const [showForm, setShowForm] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'All' | 'Active' | 'Under review'>('All')
  const [formError, setFormError] = useState('')
  function addBoat(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const boat: Boat = { id: crypto.randomUUID(), name: String(data.get('name')).trim(), registration: String(data.get('registration')).trim().toUpperCase(), status: 'Review', owner: readStored<{name:string}>('fbsa_session', {name:'Current owner'}).name, fishermen: 0, updated: null }
    if (boats.some(item => item.registration.toLowerCase() === boat.registration.toLowerCase())) {
      setFormError(t('A boat with that identification number already exists.'))
      return
    }
    setFormError('')
    const next = [boat, ...boats]; setBoats(next); saveStored('fbsa_boats', next); addNotification('Boat submitted for review', `Registration: ${boat.registration}`); setShowForm(false)
  }
  const visibleBoats = boats.filter(boat => {
    const matchesQuery = `${boat.name} ${boat.registration} ${boat.owner}`.toLowerCase().includes(query.toLowerCase())
    const matchesFilter = filter === 'All' || (filter === 'Active' ? boat.status === 'Active' : boat.status === 'Review')
    return matchesQuery && matchesFilter
  })
  return <><div className="page-heading"><div><span className="eyebrow">{t('FLEET MANAGEMENT')}</span><h1>{role === 'owner' ? t('My boats') : t('Registered boats')}</h1></div>{(role === 'owner' || role === 'admin') && <button className="primary" aria-expanded={showForm} onClick={() => { setShowForm(!showForm); setFormError('') }}>{showForm ? t('Cancel') : `+ ${t('Register boat')}`}</button>}</div>
    {showForm && <form className="card form-card" onSubmit={addBoat}><h2>{t('Register a boat')}</h2><div className="form-grid"><label>{t('Boat name')}<input name="name" required /></label><label>{t('Identification number')}<input name="registration" required /></label></div><p className="form-hint">{t('Submitted boats start under review and have no location until a fisherman shares GPS.')}</p>{formError && <p className="form-error" role="alert">{formError}</p>}<div className="modal-actions"><button type="button" className="outline" onClick={() => { setShowForm(false); setFormError('') }}>{t('Cancel')}</button><button className="primary" type="submit">{t('Submit for review')}</button></div></form>}
    <div className="fleet-toolbar card"><input aria-label={t('Search boats')} value={query} onChange={event => setQuery(event.target.value)} placeholder={t('Search boat name or registration...')} /><div>{(['All','Active','Under review'] as const).map(option => <button key={option} className={filter === option ? 'filter active' : 'filter'} aria-pressed={filter === option} onClick={() => setFilter(option)}>{t(option)}</button>)}</div></div>
    <div className="table-card card"><div className="table-head"><span>{t('Boat')}</span><span>{t('Status')}</span><span>{t('Fishermen')}</span><span>{t('Last location')}</span></div>{visibleBoats.length ? visibleBoats.map(boat => { const state = statusFor(boat.updated); const location = boat.lat != null && boat.lng != null; return <article className="boat-row" key={boat.id}><div><span className="boat-thumb"><Ship /></span><div><strong>{boat.name}</strong><small>{boat.registration} · {boat.owner}</small></div></div><span><b className={'badge ' + (boat.status === 'Review' ? 'warning' : state.className)}>{t(boat.status === 'Review' ? 'Under review' : state.label)}</b></span><span>{boat.fishermen ?? t('Unavailable')}</span><span><strong>{boat.updated ? timeAgo(boat.updated, t) : t('No location reported')}</strong><small>{location ? `${boat.lat?.toFixed(3)}, ${boat.lng?.toFixed(3)}` : t('GPS position unavailable')}</small></span>{role === 'admin' && boat.status === 'Review' && <div className="row-actions"><button className="outline" onClick={() => { const next = boats.map(item => item.id === boat.id ? {...item, status:'Active' as const} : item); setBoats(next); saveStored('fbsa_boats', next); addNotification('Boat registration approved', boat.registration) }}>{t('Approve')}</button><button className="outline" onClick={() => { const next = boats.filter(item => item.id !== boat.id); setBoats(next); saveStored('fbsa_boats', next) }}>{t('Reject')}</button></div>}</article> }) : <div className="empty-state"><Ship /><h2>{t('No boats found')}</h2><p>{t('Try another search or status filter.')}</p></div>}</div>
  </>
}

function AlertsPage() {
  const { language, t } = useLanguage()
  const alerts = readStored<Alert[]>('fbsa_alerts', [])
  return <><div className="page-heading"><div><span className="eyebrow">{t('EMERGENCY HISTORY')}</span><h1>{t('SOS alerts')}</h1></div></div><div className="card list-card">{alerts.length ? alerts.map(alert => <article className="alert-row" key={alert.id}><div className="alert-icon"><LifeBuoy /></div><div><strong>{alert.boat} · {alert.fisherman}</strong><small>{new Date(alert.time).toLocaleString(language === 'so' ? 'so-SO' : 'en-US')} · {alert.lat != null && alert.lng != null ? `${alert.lat.toFixed(4)}, ${alert.lng.toFixed(4)}` : t('GPS position unavailable')}</small></div><div className="alert-state"><b className={'badge ' + (alert.status === 'Server confirmed' ? 'success' : 'warning')}>{t(alert.status)}</b><small>{t('Server confirmation has not been received.')}</small></div></article>) : <div className="empty-state"><LifeBuoy /><h2>{t('No emergency alerts')}</h2><p>{t('No SOS requests have been recorded on this device.')}</p></div>}</div></>
}

function ProfilePage() {
  const { t } = useLanguage()
  const session = readStored<{ role: Role; name: string; language: 'en' | 'so' }>('fbsa_session', { role:'fisherman', name:'Fisherman', language:'en' })
  const [saved, setSaved] = useState(false)
  const [linkStatus, setLinkStatus] = useState(() => readStored<'Not linked' | 'Request sent' | 'Approved'>('fbsa_family_link', 'Not linked'))
  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    saveStored('fbsa_profile', { name: data.get('name'), phone: data.get('phone'), emergency: data.get('emergency') })
    saveStored('fbsa_session', { ...session, name: String(data.get('name') || session.name) })
    addNotification('Profile updated', 'Your profile and emergency contact details were saved on this device.')
    setSaved(true)
  }
  const profile = readStored<{name?: string; phone?: string; emergency?: string}>('fbsa_profile', {})
  return <><div className="page-heading"><div><span className="eyebrow">{t('ACCOUNT SETTINGS')}</span><h1>{t('Profile & safety details')}</h1></div></div>
    <form className="profile-grid" onSubmit={save}>
      <section className="card profile-card"><div className="profile-avatar">{session.name.slice(0,1).toUpperCase()}</div><h2>{session.name}</h2><p>{t(roleLabels[session.role])}</p><span className="badge success">{t('Account active')}</span>
        <div className="profile-fields"><label>{t('Full name')}<input name="name" defaultValue={profile.name || session.name} required /></label><label>{t('Phone number')}<input name="phone" defaultValue={profile.phone || ''} placeholder="+252" /></label><label>{t('Emergency contact')}<input name="emergency" defaultValue={profile.emergency || ''} placeholder="+252" /></label></div>
        <button className="primary full" type="submit">{t('Save profile')}</button>{saved && <p className="save-confirm"><CircleCheck size={14}/> {t('Profile saved on this device')}</p>}
      </section>
      <section className="card profile-side"><div className="card-header"><div><h2>{t('Account controls')}</h2><p>{t('Connected safety services')}</p></div></div>
        <div className="control-row"><div><strong>{t('GPS permission')}</strong><small>{t('Used only for location sharing')}</small></div><span className="badge warning">{t('Manage in device settings')}</span></div>
        <div className="control-row"><div><strong>{t('Family linking')}</strong><small>{t(linkStatus)}</small></div><button type="button" className="outline" onClick={() => { const next = linkStatus === 'Not linked' ? 'Request sent' : linkStatus === 'Request sent' ? 'Approved' : 'Not linked'; setLinkStatus(next); saveStored('fbsa_family_link', next); addNotification('Family link changed', `Link status: ${next}`) }}>{t(linkStatus === 'Not linked' ? 'Send request' : linkStatus === 'Request sent' ? 'Approve demo' : 'Remove link')}</button></div>
        <div className="control-row"><div><strong>{t('Subscription')}</strong><small>{t(session.role === 'family' ? 'Free linked access' : '$2 fisherman / $5 owner monthly')}</small></div><span className="badge success">{t('Local status')}</span></div>
      </section>
    </form></>
}

function NotificationsPage() {
  const { language, t } = useLanguage()
  const [items, setItems] = useState<AppNotification[]>(() => readStored<AppNotification[]>('fbsa_notifications', []))
  useEffect(() => {
    const refresh = () => setItems(readStored<AppNotification[]>('fbsa_notifications', []))
    window.addEventListener('fbsa-data-change', refresh)
    return () => window.removeEventListener('fbsa-data-change', refresh)
  }, [])
  function setRead(id: string, read: boolean) {
    const next = items.map(item => item.id === id ? { ...item, read } : item)
    setItems(next)
    saveStored('fbsa_notifications', next)
  }
  function markAllRead() {
    const next = items.map(item => ({ ...item, read: true }))
    setItems(next)
    saveStored('fbsa_notifications', next)
  }
  const unread = items.some(item => !item.read)
  return <><div className="page-heading"><div><span className="eyebrow">{t('UPDATES')}</span><h1>{t('Notifications')}</h1><p className="page-subtitle">{t('Review the latest safety alerts and system updates.')}</p></div>{unread && <button className="outline" onClick={markAllRead}>{t('Mark all read')}</button>}</div><div className="card list-card">{items.length ? items.map(item => <article className={'alert-row notification-row ' + (item.read ? 'is-read' : 'is-unread')} key={item.id}><div className="alert-icon"><Bell /></div><div><strong>{t(item.title)}</strong><small>{t(item.text)}</small><small>{new Date(item.time).toLocaleString(language === 'so' ? 'so-SO' : 'en-US')}</small></div><button className="notification-read" onClick={() => setRead(item.id, !item.read)}>{t(item.read ? 'Mark unread' : 'Mark read')}</button></article>) : <div className="empty-state"><Bell /><h2>{t('No notifications yet')}</h2><p>{t('Notifications generated by actions in this demo will appear here.')}</p></div>}</div></>
}

function AdminDashboard() {
  const { t } = useLanguage()
  const boats = readStored<Boat[]>('fbsa_boats', demoBoats)
  const demoUsers = readStored<Array<{email:string;name:string;role:Role}>>('fbsa_demo_accounts', [])
  const alerts = readStored<Alert[]>('fbsa_alerts', [])
  const verifiedPayments = readStored<string[]>('fbsa_verified_payments', ['Hassan Ali'])
  const [range, setRange] = useState<'Last 7 days' | 'Last 30 days' | 'Last 90 days'>('Last 30 days')
  const [rangeOpen, setRangeOpen] = useState(false)
  const rangeRef = useDismissable(rangeOpen, setRangeOpen)
  return <><div className="page-heading"><div><span className="eyebrow">{t('ADMINISTRATION')}</span><h1>{t('System overview')}</h1></div><div className="period-picker" ref={rangeRef}><button className="outline" aria-expanded={rangeOpen} aria-controls="admin-period-menu" onClick={() => setRangeOpen(!rangeOpen)}>{t(range)} <span>⌄</span></button>{rangeOpen && <div className="period-menu" id="admin-period-menu" role="menu"><strong>{t('Select a time period')}</strong>{(['Last 7 days','Last 30 days','Last 90 days'] as const).map(item => <button key={item} role="menuitem" className={range === item ? 'selected' : ''} onClick={() => { setRange(item); setRangeOpen(false) }}>{t(item)}</button>)}</div>}</div></div>
    <div className="sample-banner">{t('Sample workspace data')}</div>
    <div className="metric-grid"><Metric title={t('Total users')} value={String(3 + demoUsers.length)} note={t('Includes sample accounts and local signups')} icon={<Users />} /><Metric title={t('Registered boats')} value={String(boats.length)} note={t('Local demo registry')} icon={<Ship />} /><Metric title={t('Active subscriptions')} value={String(verifiedPayments.length)} note={t('Manually verified demo payments')} icon={<Wallet />} /><Metric title={t('Emergency reports')} value={String(alerts.length)} note={t(alerts.length ? 'Review pending SOS records' : 'No SOS reports recorded')} icon={<LifeBuoy />} /></div>
    <section className="card"><div className="card-header"><div><h2>{t('Recent system activity')}</h2><p>{t('Latest actions across the platform')}</p></div></div>
      <div className="activity-list">
        {alerts.slice(0, 3).map(alert => <article key={alert.id}><span className="activity-dot warning-dot" /><div><strong>{t('SOS alert queued')} · {alert.boat}</strong><small>{new Date(alert.time).toLocaleString()}</small></div></article>)}
        {boats.filter(boat => boat.status === 'Review').slice(0,3).map(boat => <article key={boat.id}><span className="activity-dot" /><div><strong>{t('Boat submitted for review')} · {boat.name}</strong><small>{boat.registration}</small></div></article>)}
        {!alerts.length && !boats.some(boat => boat.status === 'Review') && <div className="empty-state"><CircleCheck /><h2>{t('No recent activity')}</h2><p>{t('System activity generated locally will appear here.')}</p></div>}
      </div>
    </section>
  </>
}

function AdminUsers() {
  const { t } = useLanguage()
  const [suspended, setSuspended] = useState<string[]>(() => readStored<string[]>('fbsa_suspended_users', []))
  const signups = readStored<Array<{email:string;name:string;role:Role}>>('fbsa_demo_accounts', [])
  const rows = [...[
    {name:'Hassan Ali', role:'fisherman' as Role},
    {name:'Amina Omar', role:'family' as Role},
    {name:'Maryan Yusuf', role:'owner' as Role},
  ], ...signups.map(account => ({name:account.name, role:account.role}))]
  function toggle(name: string) {
    const next = suspended.includes(name) ? suspended.filter(item => item !== name) : [...suspended, name]
    setSuspended(next); saveStored('fbsa_suspended_users', next)
  }
  return <><div className="page-heading"><div><span className="eyebrow">{t('USER ADMINISTRATION')}</span><h1>{t('Manage users')}</h1></div></div><div className="sample-banner">{t('Sample accounts plus accounts created in this browser')}</div><div className="card table-card"><div className="table-head"><span>{t('User')}</span><span>{t('Role')}</span><span>{t('Status')}</span><span>{t('Action')}</span></div>{rows.map(({name,role}) => { const isSuspended = suspended.includes(name); return <article className="user-row" key={`${name}-${role}`}><strong>{name}</strong><span>{t(roleLabels[role])}</span><span><b className={'badge ' + (isSuspended ? 'warning' : 'success')}>{t(isSuspended ? 'Suspended' : 'Active')}</b></span><button className="outline" onClick={() => { toggle(name); addNotification(isSuspended ? 'Account reactivated' : 'Account suspended', name) }}>{t(isSuspended ? 'Reactivate' : 'Suspend')}</button></article> })}</div></>
}

function PaymentsPage() {
  const { t } = useLanguage()
  const [verified, setVerified] = useState<string[]>(() => readStored<string[]>('fbsa_verified_payments', ['Hassan Ali']))
  const rows = [['Hassan Ali', 'Fisherman', '$2'], ['Maryan Yusuf', 'Boat Owner', '$5']]
  function toggle(name: string) {
    const next = verified.includes(name) ? verified.filter(item => item !== name) : [...verified, name]
    setVerified(next); saveStored('fbsa_verified_payments', next); addNotification('Payment status updated', `${name}: ${next.includes(name) ? 'Verified' : 'Pending'}`)
  }
  return <><div className="page-heading"><div><span className="eyebrow">{t('SUBSCRIPTION MANAGEMENT')}</span><h1>{t('Payments')}</h1></div></div><div className="sample-banner">{t('Manual verification only · no payment gateway is connected.')}</div><div className="card table-card"><div className="table-head"><span>{t('Account')}</span><span>{t('Plan')}</span><span>{t('Amount')}</span><span>{t('Status')}</span></div>{rows.map(row => { const isVerified = verified.includes(row[0]); return <article className="payment-row" key={row[0]}><strong>{row[0]}</strong><strong>{t(row[1])}</strong><strong>{row[2]}</strong><button className="outline" aria-pressed={isVerified} onClick={() => toggle(row[0])}><b className={'badge ' + (isVerified ? 'success' : 'warning')}>{t(isVerified ? 'Verified' : 'Verify payment')}</b></button></article> })}</div></>
}
function App() {
  return <LanguageProvider><BrowserRouter><Routes><Route path="/login" element={<Login />} /><Route path="/*" element={<Shell />} /></Routes></BrowserRouter></LanguageProvider>
}

export default App
