import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  LockKeyhole,
  MessageCircle,
  Mic,
  Radio,
  SendHorizontal,
  Sparkles,
  Target,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import { active, buckets, ready, last, type Bucket, type User, type Pick, type Ball } from '../lib/cricket'
import { useLive, api, base } from './live'

type Actions = { user?: User; login: () => void; notice: (s: string) => void }
export function Predict({ user, login, notice }: Actions) {
  const { data, status, version } = useLive()
  const b = data!.board,
    c = active(b),
    target = ready(b)
  const { cycle, innings, over } = target
  const [picks, setPicks] = useState<Pick[]>([]),
    [busy, post] = useState(false)
  const [value, set] = useState<Bucket>()
  const key = cycle + '-' + innings + '-' + over
  const current = picks.find((p) => p.cycle === cycle && p.innings === innings && p.over === over)
  const lastPick = picks.find((p) => p.points !== null || p.void)
  const selected = current?.bucket ?? value
  useEffect(() => set(undefined), [key])
  useEffect(() => {
    if (!user) {
      setPicks([])
      return
    }
    let cancelled = false
    void api(base + '/predictions/me')
      .then(({ predictions }) => {
        if (!cancelled) setPicks(predictions)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user?.id, version])
  async function submit() {
    if (!user) return login()
    if (!selected) return notice('Choose a runs bucket first.')
    post(true)
    try {
      const { prediction } = await api(base + '/predictions', { ...target, bucket: selected })
      setPicks((old) => [prediction, ...old])
      notice('Prediction saved for over ' + over + '.')
    } catch (e) {
      notice((e as Error).message)
    } finally {
      post(false)
    }
  }
  const other = cycle !== b.cycle || innings !== b.innings
  const remaining = c.thisOver.length ? 6 - (c.legalBalls % 6) : 0
  return (
    <section className="panel predict" id="predict">
      <div className="predictTitle">
        <Target size={22} />
        <h2>Predict & win</h2>
        <span>
          <Zap size={13} fill="currentColor" />
          10 pts
        </span>
      </div>
      <div className="question">
        <h3>Runs in over {over}?</h3>
        <span>
          {other
            ? cycle !== b.cycle
              ? 'Next match'
              : 'Next innings'
            : remaining
              ? remaining + ' ball' + (remaining === 1 ? '' : 's') + ' left'
              : 'Starts shortly'}
        </span>
      </div>
      <div className="choices" role="group" aria-label="Runs in the next over">
        {buckets.map((v) => (
          <button key={v} aria-pressed={selected === v} onClick={() => set(v)} disabled={!!current || busy}>
            <strong>{v.replace('-', '–')}</strong>
            <span>runs</span>
          </button>
        ))}
      </div>
      <button className="primary wide" disabled={!!current || busy || status !== 'live'} onClick={submit}>
        {current ? (
          <>
            <Check size={17} />
            Pick locked in
          </>
        ) : busy ? (
          'Saving…'
        ) : (
          <>
            {user ? 'Submit prediction' : 'Sign in to predict'}
            <ArrowRight size={18} />
          </>
        )}
      </button>
      <div className="fine">
        {lastPick ? (
          <>
            <Trophy size={14} />
            Over {lastPick.over} · {lastPick.void ? 'Voided' : '+' + lastPick.points + ' pts'}
          </>
        ) : (
          <>
            <LockKeyhole size={13} />
            Locks on the first ball of the over
          </>
        )}
      </div>
    </section>
  )
}

const quick = [
  'Who is the top scorer?',
  'What is the run rate?',
  'How many sixes so far?',
  'What happened last over?',
]
function bot(d: Ball) {
  if (d.end) return d.end
  if (d.isWicket)
    return `Wicket! ${last(d.bowler)} bowls ${last(d.batter)}. ${d.score.runs}/${d.score.wickets}.`
  if (d.overTotal !== undefined)
    return `Over ${d.over} wraps up with ${d.overTotal} runs. The score is ${d.score.runs}/${d.score.wickets}.`
  return `Six for ${last(d.batter)}! ${d.shot[0].toUpperCase() + d.shot.slice(1)}.`
}
type Recognition = {
  lang: string
  start: () => void
  stop: () => void
  onresult: (e: { results: { transcript: string }[][] }) => void
  onend: () => void
  onerror: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}
export function Room({
  user,
  login,
  notice,
  ask,
  switchTo,
}: Actions & { ask: boolean; switchTo: (v: boolean) => void }) {
  const { data, status } = useLive()
  const { messages, balls } = data!
  const [draft, type] = useState(''),
    [question, setQuestion] = useState(''),
    [busy, post] = useState(false)
  const [answers, append] = useState<{ q: string; a: string }[]>([])
  const [listening, listen] = useState(false),
    [unread, mark] = useState(false)
  const box = useRef<HTMLDivElement>(null),
    scrolled = useRef(false)
  const recognition = useRef<Recognition | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const items = [
    ...messages,
    ...balls
      .filter((d) => d.end || d.isWicket || d.overTotal !== undefined || d.runs === 6)
      .slice(0, 3)
      .map((d) => ({
        name: 'Match bot',
        text: bot(d),
        at: d.timestamp,
        id: -d.seq,
      })),
  ].sort((a, b) => a.at - b.at)
  const latest = ask ? answers.length : items.at(-1)?.id
  function bottom() {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
    scrolled.current = false
    mark(false)
  }
  useEffect(() => {
    bottom()
  }, [ask])
  useEffect(() => {
    if (!scrolled.current || ask) bottom()
    else mark(true)
  }, [latest, ask, busy])
  useEffect(
    () => () => {
      recognition.current?.stop()
    },
    [],
  )
  useEffect(() => {
    append([])
  }, [user?.id])
  async function send(text: string) {
    if (!user) return login()
    if (!text.trim() || busy) return
    post(true)
    try {
      if (ask) {
        const { answer } = await api(base + '/ask', { question: text })
        append((old) => [...old, { q: text, a: answer }])
        setQuestion('')
      } else {
        await api(base + '/chat', { text })
        type('')
        bottom()
      }
    } catch (e) {
      notice((e as Error).message)
    } finally {
      post(false)
      field.current?.focus()
    }
  }
  function voice() {
    if (listening) return recognition.current?.stop()
    const w = window as SpeechWindow
    const Speech = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!Speech) return notice('Speech recognition isn’t supported here. Type your question instead.')
    const rec = (recognition.current = new Speech())
    rec.lang = 'en-IN'
    rec.onresult = (e) => setQuestion(e.results[0][0].transcript)
    rec.onend = () => listen(false)
    rec.onerror = () => notice('Couldn’t hear you. Check microphone access or type your question.')
    try {
      rec.start()
      listen(true)
    } catch {
      listen(false)
    }
  }
  const value = ask ? question : draft
  return (
    <section id="room" className="panel room">
      <div className="tabs">
        <button className={!ask ? 'current' : ''} aria-pressed={!ask} onClick={() => switchTo(false)}>
          <MessageCircle size={17} />
          Fan chat
        </button>
        <button className={ask ? 'current' : ''} aria-pressed={ask} onClick={() => switchTo(true)}>
          <Sparkles size={17} className="purple" />
          Ask the match
        </button>
      </div>
      <div
        ref={box}
        className="messages"
        role="log"
        aria-label={ask ? 'Private match answers' : 'Fan messages'}
        onScroll={() => {
          const el = box.current!
          scrolled.current = el.scrollHeight - el.scrollTop - el.clientHeight > 45
          if (!scrolled.current) mark(false)
        }}
      >
        {ask ? (
          <>
            {!answers.length && (
              <div className="suggest">
                <Sparkles className="purple" />
                <h3>Ask about this match</h3>
                <p>Answers come from the live scorecard.</p>
                {quick.map((q) => (
                  <button
                    key={q}
                    onClick={() => {
                      setQuestion(q)
                      void send(q)
                    }}
                  >
                    {q}
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            )}
            {answers.map(({ q, a }, i) => (
              <div className="pair" key={i}>
                <p>{q}</p>
                <div>
                  <Sparkles size={17} className="purple" />
                  <span>{a}</span>
                </div>
              </div>
            ))}
            {busy && <div className="fine">Checking the scorecard…</div>}
          </>
        ) : (
          <>
            {!items.length && (
              <div className="empty">
                <MessageCircle />
                Start the conversation.
                <br />
                Who’s winning this one?
              </div>
            )}
            {items.map((m, i) => (
              <article key={m.id} className="message">
                <span className={'avatar ' + (m.id < 0 ? 'bot' : 'tone' + (m.name.charCodeAt(0) % 3))}>
                  {m.id < 0 ? <Radio size={17} /> : m.name.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <h4>
                    {m.name}{' '}
                    <time>
                      {new Date(m.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </time>
                  </h4>
                  <p>{m.text}</p>
                </div>
              </article>
            ))}
          </>
        )}
      </div>
      {unread && (
        <button className="jump" onClick={bottom}>
          New messages ↓
        </button>
      )}
      <div className="compose">
        {!ask && (
          <div className="emojis">
            {['🔥', '👏', '🇮🇳', '🇦🇺', '🏏', '🙌'].map((icon) => (
              <button
                key={icon}
                onClick={() => {
                  if (draft.length < 316) type(draft + icon)
                  field.current?.focus()
                }}
              >
                {icon}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            void send(value)
          }}
        >
          <input
            ref={field}
            value={value}
            onChange={(e) => (ask ? setQuestion : type)(e.target.value)}
            maxLength={320}
            aria-label={ask ? 'Ask the match' : 'Chat message'}
            placeholder={
              listening
                ? 'Listening…'
                : ask
                  ? 'Ask a question…'
                  : user
                    ? 'Write a message…'
                    : 'Sign in to chat…'
            }
          />
          {ask && (
            <button
              className="mic"
              type="button"
              onClick={voice}
              aria-label={listening ? 'Stop listening' : 'Voice question'}
            >
              {listening ? <X /> : <Mic size={18} />}
            </button>
          )}
          <button
            className="send"
            disabled={busy || status !== 'live' || (!!user && !value.trim())}
            aria-label={ask ? 'Submit question' : 'Send message'}
          >
            <SendHorizontal size={18} />
          </button>
        </form>
        {!user && (
          <button className="fine join" onClick={login}>
            Sign in to {ask ? 'ask a question' : 'join the conversation'} <ArrowRight size={13} />
          </button>
        )}
      </div>
    </section>
  )
}
