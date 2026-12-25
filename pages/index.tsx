import { useRef, useState, useEffect, type FormEvent, type ReactNode } from 'react'
import Head from 'next/head'
import { signIn, signOut, useSession } from 'next-auth/react'
import {
  Activity,
  ArrowRight,
  Bell,
  BellRing,
  ChevronDown,
  LoaderCircle,
  LogOut,
  MessageCircle,
  Moon,
  Radio,
  RefreshCw,
  Sparkles,
  Sun,
  Target,
  Trophy,
  UserRound,
  WifiOff,
  X,
  Play,
} from 'lucide-react'
import { Feed, Rankings, Score } from '../ui/score'
import { Predict, Room } from '../ui/social'
import { api, base, useStream } from '../ui/live'
import type { User } from '../lib/cricket'

function Modal({ close, children, label }: { close: () => void; children: ReactNode; label: string }) {
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = el.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={el}
      className="panel modal"
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="modalbody">
        <button className="icon close" aria-label="Close" onClick={close}>
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  )
}

function Account({ user, close }: { user?: User; close: () => void }) {
  const [create, toggle] = useState(false),
    [busy, working] = useState(false),
    [msg, info] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    working(true)
    info('')
    const data = Object.fromEntries(new FormData(e.currentTarget))
    try {
      if (create) await api('/api/auth/signup', data)
      const result = await signIn('credentials', {
        email: data.email,
        password: data.password,
        redirect: false,
      })
      if (!result?.ok || result.error) throw Error('Check your email or password and try again.')
      close()
    } catch (e) {
      info((e as Error).message)
    } finally {
      working(false)
    }
  }
  return user ? (
    <div className="account">
      <span className="avatar bot">{user.name[0].toUpperCase()}</span>
      <h2>{user.name}</h2>
      <p>{user.email}</p>
      {user.role === 'admin' && (
        <>
          <h3>Simulator controls</h3>
          <button
            className="primary wide"
            disabled={busy}
            onClick={async () => {
              working(true)
              try {
                const { ball } = await api(base + '/simulate', {})
                info('Delivered ball ' + ball.seq)
              } catch (e) {
                info((e as Error).message)
              } finally {
                working(false)
              }
            }}
          >
            <Play size={16} />
            Bowl an extra delivery
          </button>
          <p role="status">{msg}</p>
        </>
      )}
      <button
        className="secondary wide"
        onClick={() => {
          void signOut({ redirect: false })
          close()
        }}
      >
        <LogOut size={16} /> Sign out
      </button>
    </div>
  ) : (
    <form className="account" onSubmit={submit}>
      <img src="/mark.svg" alt="" width={40} height={40} />
      <h2>{create ? 'Join Krikbuzz Live' : 'Sign in'}</h2>
      <p>Predict overs, chat with fans and ask the match.</p>
      {create && (
        <label>
          Name
          <input required name="name" autoComplete="name" maxLength={40} placeholder="Your display name" />
        </label>
      )}
      <label>
        Email
        <input type="email" required name="email" autoComplete="email" placeholder="you@example.com" />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete={create ? 'new-password' : 'current-password'}
          placeholder="At least 8 characters"
        />
      </label>
      {msg && (
        <p className="error" role="alert">
          {msg}
        </p>
      )}
      <button className="primary wide" disabled={busy}>
        {busy ? 'Please wait…' : create ? 'Create account' : 'Sign in'}
        <ArrowRight size={17} />
      </button>
      <button
        type="button"
        className="switch"
        onClick={() => {
          toggle(!create)
          info('')
        }}
      >
        {create ? 'Already a fan? Sign in' : 'New here? Create an account'}
      </button>
    </form>
  )
}

type Overlay = 'account' | 'ranks' | 'alerts' | null
export default function Home() {
  const { data, status, connect } = useStream()
  const { data: session } = useSession()
  const user = session?.user as User | undefined
  const [overlay, show] = useState<Overlay>(null)
  const [ask, setAsk] = useState(false),
    [light, theme] = useState(false),
    [subscribed, sub] = useState(false)
  const [message, tell] = useState(''),
    [busy, working] = useState(false)
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined)
  const notice = (s: string) => {
    tell(s)
    clearTimeout(timeout.current)
    timeout.current = setTimeout(() => tell(''), 4200)
  }
  const login = () => show('account')
  const close = () => show(null)
  const live = status === 'live'
  const actions = { user, login, notice }
  useEffect(() => {
    try {
      theme(localStorage.getItem('krik-theme') === 'light')
    } catch {}
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      void navigator.serviceWorker.ready
        .then((r) => r.pushManager.getSubscription())
        .then((s) => sub(!!s))
        .catch(() => {})
    }
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('light', light)
    try {
      localStorage.setItem('krik-theme', light ? 'light' : 'dark')
    } catch {}
  }, [light])
  const move = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start' })
  function room(ai: boolean) {
    setAsk(ai)
    move('room')
  }
  async function alerts() {
    working(true)
    try {
      if (
        !data?.pushKey ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      )
        throw Error('Push requires a supported browser and a secure connection.')
      const reg = await navigator.serviceWorker.getRegistration()
      if (!reg) throw Error('Wicket alerts are available in the production build.')
      const existing = await reg.pushManager.getSubscription()
      if (existing && subscribed) {
        await api('/api/notifications', { endpoint: existing.endpoint, unsubscribe: true })
        await existing.unsubscribe()
        sub(false)
        notice('Wicket alerts off')
      } else {
        if ((await Notification.requestPermission()) !== 'granted')
          throw Error('Allow notifications in your browser to get wicket alerts.')
        const value =
          existing ||
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: data.pushKey }))
        await api('/api/notifications', value.toJSON())
        sub(true)
        notice('Wicket alerts on')
      }
    } catch (e) {
      notice((e as Error).message)
    } finally {
      working(false)
      close()
    }
  }
  return (
    <>
      <Head>
        <title>Krikbuzz Live · India vs Australia</title>
        <meta
          name="description"
          content="Live simulated T20 cricket with ball-by-ball commentary, scorecards, predictions and fan chat."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      <a href="#main" className="skip">
        Skip to match
      </a>
      <header>
        <div className="wrap navbar">
          <a href="/" className="logo" aria-label="Krikbuzz Live home">
            <img src="/mark.svg" width="34" height="34" alt="" />
            Krikbuzz<span>Live</span>
          </a>
          <nav>
            <button className="navitem active" onClick={() => move('match')}>
              <Radio />
              Live match
            </button>
            <button className="navitem" onClick={() => show('ranks')}>
              <Trophy />
              Leaderboard
            </button>
            <button className="navitem" onClick={() => room(true)}>
              <Sparkles className="purple" />
              Ask the match
            </button>
          </nav>
          <div className="controls">
            <button
              className="icon"
              aria-label={light ? 'Dark mode' : 'Light mode'}
              onClick={() => theme(!light)}
            >
              {light ? <Moon /> : <Sun />}
            </button>
            <button className="icon" onClick={() => show('alerts')} aria-label="Wicket notifications">
              {subscribed ? <BellRing className="green" /> : <Bell />}
            </button>
            <i />
            <button className={'sign ' + (user ? 'profile' : '')} onClick={login}>
              {user ? (
                <>
                  <span className="avatar bot">{user.name[0].toUpperCase()}</span>
                  <span>{user.name}</span>
                  <ChevronDown size={15} />
                </>
              ) : (
                <>
                  <UserRound size={16} />
                  Sign in
                </>
              )}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap" id="main">
        <div className="heading">
          <h1>
            India <span>vs</span> Australia
          </h1>
          <div className="matchInfo">
            T20 Series <i /> Match {data?.board.cycle ?? 1}
          </div>
          <span className="sim">
            <Activity size={14} />
            Simulated match
          </span>
        </div>
        {status !== 'loading' && !live && (
          <div className="offline" role="status">
            <WifiOff size={17} />
            {status === 'offline'
              ? 'Offline · Showing saved scores'
              : status === 'error'
                ? 'Unable to load the match'
                : status === 'connecting'
                  ? 'Catching up…'
                  : 'Reconnecting to the match…'}
            <button onClick={connect}>
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        )}
        {data ? (
          <div className="gridMain">
            <Score b={data.board} live={live} />
            <Predict {...actions} />
            <Feed key={data.board.cycle} b={data.board} balls={data.balls} />
            <Room {...actions} ask={ask} switchTo={setAsk} />
          </div>
        ) : status === 'loading' ? (
          <div className="gridMain loading" role="status">
            <div className="panel">
              <LoaderCircle className="spin" /> Loading the match…
            </div>
            <div className="panel" />
            <div className="panel" />
            <div className="panel" />
          </div>
        ) : null}
        <footer>
          Krikbuzz Live <span>·</span> Simulated T20 cricket{' '}
          {data && data.ai !== 'live' && (
            <span>· {data.ai === 'off' ? 'Local match insights' : 'Automatic score commentary'}</span>
          )}
        </footer>
      </main>
      <div className="dock">
        <button onClick={() => move('match')}>
          <Radio />
          Live
        </button>
        <button onClick={() => move('predict')}>
          <Target />
          Predict
        </button>
        <button onClick={() => room(false)}>
          <MessageCircle />
          Chat
        </button>
        <button onClick={() => room(true)}>
          <Sparkles />
          Ask
        </button>
        <button onClick={() => show('ranks')}>
          <Trophy />
          Ranks
        </button>
      </div>
      {overlay && (
        <Modal
          close={close}
          label={overlay === 'ranks' ? 'Leaderboard' : overlay === 'alerts' ? 'Wicket alerts' : 'Account'}
        >
          {overlay === 'account' ? (
            <Account user={user} close={close} />
          ) : overlay === 'ranks' ? (
            <Rankings rows={data?.leaderboard ?? []} id={user?.id} />
          ) : (
            <div className="account">
              <BellRing size={29} className="green" />
              <h2>Wicket alerts</h2>
              <p>
                Get a notification on this device whenever a batter is dismissed in the simulated match.
                Deliveries run every few seconds.
              </p>
              <button className="primary wide" disabled={busy} onClick={alerts}>
                {subscribed ? 'Turn off alerts' : 'Enable alerts'}
              </button>
            </div>
          )}
        </Modal>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  )
}
