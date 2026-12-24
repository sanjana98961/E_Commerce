import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import {
  AutoAwesome, Close, KeyboardArrowDown, Mic, RestartAlt, Send, Stop, VolumeOff, VolumeUp,
} from '@mui/icons-material'
import { assistantApi } from '../../api'
import { getErrorMessage } from '../../requestMethod'
import { setCart } from '../../Redux/Cartredux'
import { setWishlist } from '../../Redux/wishlistRedux'
import { logout } from '../../Redux/ApiCallsLogin'
import { speechSupport, useSpeechRecognition, useSpeechSynthesis } from '../../hooks/useSpeech'
import { formatPrice, imgFallback } from '../../utils/format'

const STORAGE_KEY = 'assistantSession'
const PREFS_KEY = 'assistantPrefs'
const MAX_SAVED_MESSAGES = 40

const LANGUAGES = [
  { code: 'en-IN', label: 'EN', name: 'English / Hinglish' },
  { code: 'hi-IN', label: 'हिं', name: 'हिन्दी' },
]

const SUGGESTIONS = [
  'Show me shoes under ₹2000',
  'Mujhe sasti t-shirt dikhao',
  "What's in my cart?",
  'Show my previous orders',
]

const newId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

const readJSON = (storage, key, fallback) => {
  try { return JSON.parse(storage.getItem(key)) ?? fallback } catch { return fallback }
}

// ---------------------------------------------------------------- small pieces

const Avatar = ({ status, size = 'h-9 w-9' }) => (
  <span className={`relative flex ${size} shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-indigo-600 text-white shadow`}>
    {status === 'speaking' ? (
      <span className='va-eq flex h-4 items-end gap-[2px]' aria-hidden='true'>
        <span /><span /><span /><span />
      </span>
    ) : (
      <AutoAwesome sx={{ fontSize: 18 }} />
    )}
    {status === 'listening' && <span className='absolute inset-0 animate-ping rounded-full bg-teal-400/40' aria-hidden='true' />}
  </span>
)

const STATUS_TEXT = {
  idle: 'Ask me anything about the store',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
}

const ThinkingDots = () => (
  <div className='flex items-center gap-1 px-1 py-2' aria-label='Assistant is thinking'>
    {[0, 1, 2].map((i) => (
      <span key={i} className='h-2 w-2 animate-bounce rounded-full bg-gray-400' style={{ animationDelay: `${i * 0.15}s` }} />
    ))}
  </div>
)

const ProductStrip = ({ products, resultsPath, onOpen }) => (
  <div className='mt-2'>
    <div className='-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1'>
      {products.map((p, i) => (
        <button key={p._id} type='button' onClick={() => onOpen(`/product/${p._id}`)}
          className='w-32 shrink-0 snap-start overflow-hidden rounded-lg border border-gray-200 bg-white text-left shadow-sm transition hover:border-teal-400 hover:shadow'>
          <div className='relative aspect-square bg-gray-100'>
            <img src={p.img} alt={p.title} onError={imgFallback} className='h-full w-full object-cover' loading='lazy' />
            <span className='absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-gray-900/80 text-[11px] font-bold text-white'>{i + 1}</span>
            {p.stock <= 0 && <span className='absolute bottom-1 left-1 rounded bg-gray-900/80 px-1.5 text-[10px] font-semibold text-white'>Out of stock</span>}
          </div>
          <div className='p-2'>
            <p className='line-clamp-2 text-xs font-medium text-gray-900'>{p.title}</p>
            <p className='mt-0.5 text-xs font-semibold text-teal-700'>{formatPrice(p.price)}</p>
          </div>
        </button>
      ))}
    </div>
    {resultsPath && products.length > 1 && (
      <button type='button' onClick={() => onOpen(resultsPath)} className='mt-1 text-xs font-semibold text-teal-700 hover:underline'>
        View all results on the shop page →
      </button>
    )}
  </div>
)

const ConfirmCard = ({ confirmation, resolved, busy, onDecide }) => (
  <div className='mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3'>
    <p className='text-xs font-semibold uppercase tracking-wide text-amber-800'>Please confirm</p>
    <p className='mt-1 text-sm text-gray-800'>{confirmation.summary}</p>
    {resolved ? (
      <p className='mt-2 text-xs text-gray-500'>Answered</p>
    ) : (
      <div className='mt-2 flex gap-2'>
        <button type='button' disabled={busy} onClick={() => onDecide('confirm')} className='btn-primary btn-sm'>Confirm</button>
        <button type='button' disabled={busy} onClick={() => onDecide('cancel')} className='btn-outline btn-sm'>Cancel</button>
      </div>
    )}
  </div>
)

const Message = ({ m, busy, onOpen, onDecide, onSuggest }) => {
  if (m.role === 'user') {
    return (
      <div className='flex justify-end'>
        <p className='max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-teal-600 px-3 py-2 text-sm text-white'>{m.text}</p>
      </div>
    )
  }
  if (m.role === 'notice') {
    return <p className='text-center text-xs text-gray-500'>{m.text}</p>
  }
  const isError = m.role === 'error'
  return (
    <div className='flex gap-2'>
      <Avatar status='idle' size='h-7 w-7' />
      <div className='min-w-0 max-w-[88%] flex-1'>
        <p className={`inline-block whitespace-pre-wrap rounded-2xl rounded-tl-sm px-3 py-2 text-sm ${isError ? 'bg-red-50 text-red-800' : 'bg-gray-100 text-gray-900'}`}>{m.text}</p>
        {m.products?.length > 0 && <ProductStrip products={m.products} resultsPath={m.resultsPath} onOpen={onOpen} />}
        {m.confirmation && <ConfirmCard confirmation={m.confirmation} resolved={m.resolved} busy={busy} onDecide={(d) => onDecide(m, d)} />}
        {m.suggestions && (
          <div className='mt-2 flex flex-wrap gap-1.5'>
            {m.suggestions.map((s) => (
              <button key={s} type='button' disabled={busy} onClick={() => onSuggest(s)}
                className='rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50'>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const welcome = (name) => ({
  id: 'welcome',
  role: 'assistant',
  text: `Hi${name ? ` ${name}` : ''}! I'm your shopping assistant. Ask me to find products, add them to your cart, or check your orders, by voice or by typing.`,
  suggestions: SUGGESTIONS,
})

// ---------------------------------------------------------------- assistant

const VoiceAssistant = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const dispatch = useDispatch()
  const user = useSelector((state) => state.user.currentUser)
  const cartItems = useSelector((state) => state.cart.items)

  const [saved] = useState(() => readJSON(sessionStorage, STORAGE_KEY, {}))
  const [prefs] = useState(() => readJSON(localStorage, PREFS_KEY, {}))
  const [open, setOpen] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [enabled, setEnabled] = useState(null) // null = checking
  const [conversationId, setConversationId] = useState(saved.conversationId || null)
  const [messages, setMessages] = useState(saved.messages?.length ? saved.messages : [welcome(user?.firstName)])
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [muted, setMuted] = useState(Boolean(prefs.muted))
  const [lang, setLang] = useState(prefs.lang || 'en-IN')
  const listRef = useRef(null)

  const { speaking, speak, cancel: stopSpeaking } = useSpeechSynthesis()

  // Keep the conversation across page changes and reloads (this tab only).
  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ conversationId, messages: messages.slice(-MAX_SAVED_MESSAGES) }))
  }, [conversationId, messages])
  useEffect(() => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ muted, lang }))
  }, [muted, lang])

  useEffect(() => {
    if (!open || enabled !== null) return
    assistantApi.status().then((s) => setEnabled(Boolean(s.enabled))).catch(() => setEnabled(null))
  }, [open, enabled])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  const add = useCallback((m) => setMessages((list) => [...list, { id: newId(), ...m }]), [])

  // Apply what the server did: cart and wishlist changes, navigation, logout.
  const applyEffects = useCallback((res, wasGuest) => {
    if (res.cart) dispatch(setCart(res.cart))
    if (res.wishlist) dispatch(setWishlist(res.wishlist))
    if (res.guestCart && wasGuest) dispatch(setCart(res.guestCart))
    if (res.confirmationResolved) {
      setMessages((list) => list.map((m) => (m.confirmation?.actionId === res.confirmationResolved ? { ...m, resolved: true } : m)))
    }
    if (res.logout) logout(dispatch)
    if (res.navigate) navigate(res.navigate)
  }, [dispatch, navigate])

  const send = useCallback(async ({ message, confirm }) => {
    if (busy) return
    const wasGuest = !user
    const body = {
      conversationId,
      requestId: newId(),
      message,
      confirm,
      page: location.pathname + location.search,
      guestCart: wasGuest ? cartItems.map((i) => ({ productId: i.product._id, quantity: i.quantity, size: i.size, color: i.color })) : undefined,
    }
    setBusy(true)
    stopSpeaking()
    try {
      let res
      try {
        res = await assistantApi.chat(body)
      } catch (err) {
        // No response at all (dropped connection): retry once with the same requestId,
        // which the server answers without running anything twice.
        if (err.response || err.code === 'ECONNABORTED') throw err
        res = await assistantApi.chat(body)
      }
      if (res.reset) add({ role: 'notice', text: 'Started a new conversation.' })
      setConversationId(res.conversationId)
      // The confirmation card goes with the reply that asks for it.
      add({ role: 'assistant', text: res.reply, products: res.products, resultsPath: res.resultsPath, confirmation: res.confirmation })
      applyEffects(res, wasGuest)
      if (!muted && res.reply) speak(res.reply)
    } catch (err) {
      const data = err.response?.data
      if (data?.conversationId) {
        setConversationId(data.conversationId)
        applyEffects(data, wasGuest) // e.g. the cart did change before the failure
      }
      const msg = err.response?.status === 401
        ? 'Your session has ended. Please sign in again and repeat that.'
        : err.code === 'ECONNABORTED'
          ? 'That took too long. Please try again.'
          : getErrorMessage(err)
      add({ role: 'error', text: msg })
      if (err.response?.status === 503 && /set up/.test(msg)) setEnabled(false)
    } finally {
      setBusy(false)
    }
  }, [busy, user, conversationId, location, cartItems, muted, speak, stopSpeaking, applyEffects, add])

  const { listening, interim, error: micError, setError: setMicError, start, stop } = useSpeechRecognition({
    lang,
    onFinal: (heard) => {
      add({ role: 'user', text: heard })
      send({ message: heard })
    },
  })

  const submitText = (e) => {
    e.preventDefault()
    const value = text.trim()
    if (!value || busy) return
    add({ role: 'user', text: value })
    setText('')
    send({ message: value })
  }

  const toggleMic = () => {
    if (listening) return stop()
    stopSpeaking() // let the user interrupt
    setMicError('')
    start()
  }

  const decide = (m, decision) => {
    add({ role: 'user', text: decision === 'confirm' ? 'Confirm' : 'Cancel' })
    send({ confirm: { actionId: m.confirmation.actionId, decision } })
  }

  const suggest = (s) => {
    add({ role: 'user', text: s })
    send({ message: s })
  }

  const newChat = () => {
    if (busy) return
    stopSpeaking()
    if (listening) stop()
    if (conversationId) assistantApi.reset(conversationId).catch(() => {})
    setConversationId(null)
    setMessages([welcome(user?.firstName)])
  }

  const closePanel = () => {
    stopSpeaking()
    if (listening) stop()
    setOpen(false)
    setMinimized(false)
  }

  const toggleMute = () => {
    if (!muted) stopSpeaking()
    setMuted(!muted)
  }

  // Escape closes the panel.
  useEffect(() => {
    if (!open || minimized) return undefined
    const onKey = (e) => { if (e.key === 'Escape') closePanel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, minimized])

  if (location.pathname.startsWith('/admin')) return null

  const status = listening ? 'listening' : busy ? 'thinking' : speaking ? 'speaking' : 'idle'
  const disabled = enabled === false

  // ------------------------------------------------ closed: floating button
  if (!open) {
    return (
      <button type='button' onClick={() => setOpen(true)} aria-label='Open shopping assistant'
        className='fixed bottom-5 right-5 z-[900] flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-indigo-600 text-white shadow-xl ring-4 ring-white transition hover:scale-105 focus:outline-none focus-visible:ring-teal-300'>
        <span className='absolute inset-0 animate-ping rounded-full bg-teal-400/30 [animation-duration:2.5s]' aria-hidden='true' />
        <Mic />
      </button>
    )
  }

  // ------------------------------------------------ minimized: compact bar
  if (minimized) {
    return (
      <button type='button' onClick={() => setMinimized(false)} aria-label='Restore shopping assistant'
        className='fixed bottom-5 right-5 z-[900] flex items-center gap-3 rounded-full bg-white py-2 pl-2 pr-4 shadow-xl ring-1 ring-gray-200 hover:ring-teal-300'>
        <Avatar status={status} />
        <span className='text-left'>
          <span className='block text-sm font-semibold text-gray-900'>Shopping assistant</span>
          <span className='block text-xs text-gray-500'>{STATUS_TEXT[status]}</span>
        </span>
      </button>
    )
  }

  // ------------------------------------------------ open panel
  return (
    <section role='dialog' aria-label='Shopping assistant'
      className='fixed inset-0 z-[900] flex flex-col bg-white sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[min(640px,calc(100vh-2.5rem))] sm:w-[400px] sm:overflow-hidden sm:rounded-2xl sm:shadow-2xl sm:ring-1 sm:ring-gray-200'>
      {/* header */}
      <header className='flex items-center gap-3 bg-gradient-to-r from-teal-600 to-indigo-600 px-4 py-3 text-white'>
        <Avatar status={status} />
        <div className='min-w-0 flex-1'>
          <p className='whitespace-nowrap text-sm font-semibold leading-tight'>Shopping assistant</p>
          <p className='truncate text-xs text-white/80' aria-live='polite'>{disabled ? 'Not available right now' : STATUS_TEXT[status]}</p>
        </div>
        <div className='flex items-center'>
          <div className='mr-1 flex overflow-hidden rounded-full bg-white/15 text-xs font-semibold' role='radiogroup' aria-label='Voice input language'>
            {LANGUAGES.map((l) => (
              <button key={l.code} type='button' role='radio' aria-checked={lang === l.code} title={l.name}
                onClick={() => setLang(l.code)} className={`px-2 py-1 ${lang === l.code ? 'bg-white text-teal-700' : 'text-white hover:bg-white/10'}`}>
                {l.label}
              </button>
            ))}
          </div>
          {speechSupport.synthesis && (
            <button type='button' onClick={toggleMute} aria-label={muted ? 'Turn voice replies on' : 'Mute voice replies'} title={muted ? 'Unmute' : 'Mute'}
              className='rounded-full p-1.5 hover:bg-white/15'>
              {muted ? <VolumeOff fontSize='small' /> : <VolumeUp fontSize='small' />}
            </button>
          )}
          <button type='button' onClick={newChat} disabled={busy} aria-label='Clear conversation' title='Clear conversation' className='rounded-full p-1.5 hover:bg-white/15 disabled:opacity-50'>
            <RestartAlt fontSize='small' />
          </button>
          <button type='button' onClick={() => setMinimized(true)} aria-label='Minimize assistant' title='Minimize' className='rounded-full p-1.5 hover:bg-white/15'>
            <KeyboardArrowDown fontSize='small' />
          </button>
          <button type='button' onClick={closePanel} aria-label='Close assistant' title='Close' className='rounded-full p-1.5 hover:bg-white/15'>
            <Close fontSize='small' />
          </button>
        </div>
      </header>

      {/* conversation */}
      <div ref={listRef} className='flex-1 space-y-3 overflow-y-auto bg-gray-50/60 px-4 py-4' aria-live='polite'>
        {disabled && (
          <p className='rounded-lg bg-amber-50 p-3 text-sm text-amber-900'>
            The shopping assistant isn't set up on this server yet. You can still browse and shop normally.
          </p>
        )}
        {messages.map((m) => (
          <Message key={m.id} m={m} busy={busy || disabled} onOpen={(path) => navigate(path)} onDecide={decide} onSuggest={suggest} />
        ))}
        {busy && (
          <div className='flex gap-2'><Avatar status='thinking' size='h-7 w-7' /><ThinkingDots /></div>
        )}
      </div>

      {/* live transcript / mic problems */}
      {(listening || micError) && (
        <div className={`border-t px-4 py-2 text-sm ${micError ? 'border-red-100 bg-red-50 text-red-800' : 'border-teal-100 bg-teal-50 text-teal-900'}`} aria-live='assertive'>
          {micError || (
            <span className='flex items-center gap-2'>
              <span className='va-wave flex h-4 items-center gap-[3px]' aria-hidden='true'><span /><span /><span /><span /><span /></span>
              <span className='truncate'>{interim || 'Listening… speak now'}</span>
            </span>
          )}
        </div>
      )}

      {/* input */}
      <form onSubmit={submitText} className='flex items-center gap-2 border-t border-gray-200 bg-white p-3'>
        <label htmlFor='assistant-input' className='sr-only'>Message the shopping assistant</label>
        <input id='assistant-input' value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
          disabled={disabled} placeholder={speechSupport.recognition ? 'Type or tap the mic…' : 'Type your message…'}
          className='input flex-1 rounded-full' autoComplete='off' />
        {text.trim() ? (
          <button type='submit' disabled={busy || disabled} aria-label='Send message' className='flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50'>
            <Send fontSize='small' />
          </button>
        ) : speechSupport.recognition ? (
          <button type='button' onClick={toggleMic} disabled={busy || disabled}
            aria-label={listening ? 'Stop listening' : 'Start voice input'} aria-pressed={listening}
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition disabled:opacity-50 ${listening ? 'bg-red-500 hover:bg-red-600' : 'bg-gradient-to-br from-teal-500 to-indigo-600 hover:opacity-90'}`}>
            {listening && <span className='absolute inset-0 animate-ping rounded-full bg-red-400/50' aria-hidden='true' />}
            {listening ? <Stop fontSize='small' /> : <Mic fontSize='small' />}
          </button>
        ) : null}
        {speaking && (
          <button type='button' onClick={stopSpeaking} className='btn-ghost btn-sm shrink-0' aria-label='Stop speaking'>Stop</button>
        )}
      </form>
      {!speechSupport.recognition && (
        <p className='bg-white px-4 pb-3 text-xs text-gray-500'>Voice input isn't supported in this browser (try Chrome, Edge or Safari). You can type instead.</p>
      )}
    </section>
  )
}

export default VoiceAssistant
