// Connexion admin (maquettes A1 et A1b) : e-mail et mot de passe, puis code TOTP à 6 chiffres.
// Première connexion : enrôlement de l'application d'authentification (QR code et clé), sur la même
// carte que A1b (pas de maquette dédiée). Les erreurs ne disent jamais lequel des deux champs est faux.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { SkipLink } from '../../components/ui/SkipLink.tsx'
import { isTotpCode, type AuthFailure } from '../../features/admin/auth.ts'
import { useAdminAuth } from '../../features/admin/useAdminAuth.tsx'
import { a } from './messages.fr.ts'

function Card({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-night text-paper">
      <SkipLink />
      <main id="contenu" className="px-4 pt-16 pb-16 md:pt-[10.625rem]">
        <div className="mx-auto w-full max-w-[27.5rem] rounded-paper bg-stage px-6 py-10 md:px-8">
          <h1 className="font-display text-[3.25rem] leading-none font-black uppercase">{title}</h1>
          <p className="mt-4 text-[0.9375rem] text-muted">{intro}</p>
          {children}
        </div>
      </main>
    </div>
  )
}

function ErrorLine({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} role="alert" className="mt-4 flex gap-2 text-[0.875rem] font-semibold text-warning">
      <Icon name="alert" className="mt-0.5 shrink-0" />
      {children}
    </p>
  )
}

export function LoginPage() {
  const { stage, signOut } = useAdminAuth()
  if (stage.kind === 'verify' || stage.kind === 'enroll') return <CodeStep />
  if (stage.kind === 'forbidden') {
    return (
      <Card title={a.forbidden.title} intro={a.forbidden.text(stage.email)}>
        <Button variant="secondary" fullWidth className="mt-8" onClick={() => void signOut()}>
          {a.signOut}
        </Button>
      </Card>
    )
  }
  return <PasswordStep />
}

function PasswordStep() {
  const { signIn } = useAdminAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const passwordId = useId()
  const errorId = useId()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pending) return
    if (!email.trim() || !password) {
      setError(a.login.required)
      return
    }
    setPending(true)
    setError(null)
    const failure = await signIn(email, password)
    setPending(false)
    if (failure) setError(a.login.failure[failure])
  }

  return (
    <Card title={a.login.title} intro={a.login.intro}>
      <form noValidate onSubmit={(e) => void submit(e)} className="mt-6 flex flex-col gap-5">
        <Field
          label={a.login.email}
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-describedby={error ? errorId : undefined}
        />
        <div className="flex flex-col gap-2">
          <label htmlFor={passwordId} className="font-semibold">
            {a.login.password}
          </label>
          <div className="relative">
            <input
              id={passwordId}
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby={error ? errorId : undefined}
              className="min-h-[3.125rem] w-full rounded-control border border-concrete bg-concrete pr-28 pl-4 text-body text-paper focus:border-paper"
            />
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              aria-pressed={visible}
              className="absolute inset-y-0 right-2 min-w-20 px-3 text-[0.875rem] font-semibold underline underline-offset-4"
            >
              <span aria-hidden="true">{visible ? a.login.hide : a.login.show}</span>
              <span className="sr-only">{a.login.showSr}</span>
            </button>
          </div>
        </div>
        {error && <ErrorLine id={errorId}>{error}</ErrorLine>}
        <Button
          type="submit"
          fullWidth
          className="mt-3"
          loading={pending}
          loadingLabel={a.login.submitting}
        >
          {a.login.submit}
        </Button>
        <p className="text-[0.8125rem] text-muted">{a.login.step}</p>
      </form>
    </Card>
  )
}

const EMPTY = ['', '', '', '', '', '']

function CodeStep() {
  const { stage, verifyCode, signOut } = useAdminAuth()
  const [digits, setDigits] = useState<string[]>(EMPTY)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const errorId = useId()
  const legendId = useId()

  useEffect(() => {
    inputs.current[0]?.focus()
  }, [])

  const setFrom = (index: number, value: string) => {
    const chars = value
      .replace(/\D/g, '')
      .slice(0, 6 - index)
      .split('')
    if (chars.length === 0) return
    setDigits((current) => {
      const next = [...current]
      chars.forEach((c, i) => (next[index + i] = c))
      return next
    })
    inputs.current[Math.min(index + chars.length, 5)]?.focus()
  }

  const onKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      e.preventDefault()
      setDigits((current) => current.map((d, i) => (i === index - 1 ? '' : d)))
      inputs.current[index - 1]?.focus()
    }
    if (e.key === 'ArrowLeft' && index > 0) inputs.current[index - 1]?.focus()
    if (e.key === 'ArrowRight' && index < 5) inputs.current[index + 1]?.focus()
  }

  const onPaste = (index: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    setFrom(index, e.clipboardData.getData('text'))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pending) return
    const code = digits.join('')
    if (!isTotpCode(code)) {
      setError(a.verify.incomplete)
      return
    }
    setPending(true)
    setError(null)
    const failure: AuthFailure | null = await verifyCode(code)
    setPending(false)
    if (failure) {
      setError(a.login.failure[failure === 'credentials' ? 'code' : failure])
      setDigits(EMPTY)
      inputs.current[0]?.focus()
    }
  }

  const enrolling = stage.kind === 'enroll'
  return (
    <Card
      title={enrolling ? a.enroll.title : a.verify.title}
      intro={enrolling ? a.enroll.intro : a.verify.intro}
    >
      {stage.kind === 'enroll' && (
        <div className="mt-6 flex flex-col items-start gap-3">
          <img
            src={stage.qrCode}
            alt={a.enroll.qrAlt}
            width={180}
            height={180}
            className="rounded-control bg-paper p-2"
          />
          <p className="text-[0.875rem] text-muted">{a.enroll.secret}</p>
          <code className="rounded-control bg-concrete px-3 py-2 text-[0.875rem] break-all">
            {stage.secret}
          </code>
        </div>
      )}
      <form noValidate onSubmit={(e) => void submit(e)} className="mt-6">
        <fieldset aria-describedby={error ? errorId : undefined}>
          <legend id={legendId} className="sr-only">
            {a.verify.code}
          </legend>
          <div className="grid grid-cols-6 gap-2">
            {digits.map((digit, i) => (
              <input
                // L'ordre des cases ne change jamais : l'index est une clé stable.
                key={i}
                ref={(el) => {
                  inputs.current[i] = el
                }}
                value={digit}
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                aria-label={a.verify.digit(i + 1)}
                aria-invalid={error ? true : undefined}
                onChange={(e) => {
                  let value = e.target.value
                  if (value === '') {
                    setDigits((current) => current.map((d, j) => (j === i ? '' : d)))
                    return
                  }
                  // Un chiffre tapé dans une case déjà remplie remplace l'ancien ; un code
                  // entier (collé ou proposé par le téléphone) est pris tel quel.
                  if (digit && value.length === 2) value = value.replace(digit, '')
                  setFrom(i, value)
                }}
                onKeyDown={(e) => onKeyDown(i, e)}
                onPaste={(e) => onPaste(i, e)}
                className="h-[4.25rem] min-w-0 rounded-control border border-concrete bg-concrete text-center font-display text-[2.25rem] font-black text-paper focus:border-paper"
              />
            ))}
          </div>
        </fieldset>
        {error && <ErrorLine id={errorId}>{error}</ErrorLine>}
        <Button
          type="submit"
          fullWidth
          className="mt-8"
          loading={pending}
          loadingLabel={a.verify.submitting}
        >
          {a.verify.submit}
        </Button>
      </form>
      <button
        type="button"
        onClick={() => void signOut()}
        className="mt-4 min-h-11 text-[0.875rem] font-semibold underline underline-offset-4"
      >
        {a.verify.back}
      </button>
      <p className="mt-6 text-[0.8125rem] text-muted">{a.verify.note}</p>
    </Card>
  )
}
