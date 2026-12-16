// Guests (maquette A4, RG-GST-01 à 05) : la galerie que voient les fans, dans son ordre. Les
// guests sont des souhaits, jamais des invités confirmés. Un guest déjà choisi ne se supprime
// pas : on le désactive, les set-lists déposées ne changent pas.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import {
  deleteRow,
  guestForm,
  guestRow,
  listGuests,
  moveGuest,
  saveRow,
  type AdminGuest,
  type FormErrors,
  type GuestForm,
} from '../../features/admin/catalog.ts'
import type { AdminFailure } from '../../features/admin/data.ts'
import { isImageUrl } from '../../../shared/image-url.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber } from '../../lib/format.ts'
import { a } from './messages.fr.ts'
import { FailureBanner, LINK_BUTTON, PageHeader, SwitchField, TABLE, TD, TH } from './ui.tsx'

const t = a.guests

export function GuestsPage() {
  const toast = useToast()
  const [guests, setGuests] = useState<AdminGuest[] | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState<{ guest: AdminGuest | null } | null>(null)
  const [moving, setMoving] = useState(false)

  useEffect(() => {
    let alive = true
    void listGuests().then((result) => {
      if (!alive) return
      if (result.ok) {
        setGuests(result.value)
        setFailure(null)
      } else setFailure(result.failure)
    })
    return () => {
      alive = false
    }
  }, [version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const close = useCallback(() => setEditing(null), [])

  const move = async (id: number, direction: -1 | 1) => {
    if (!guests || moving) return
    setMoving(true)
    const result = await moveGuest(guests, id, direction)
    setMoving(false)
    if (!result.ok) setFailure(result.failure)
    reload()
  }

  return (
    <>
      <PageHeader
        title={t.title}
        action={
          <Button
            size="compact"
            className="min-w-[13.75rem]"
            onClick={() => setEditing({ guest: null })}
          >
            {t.add}
          </Button>
        }
      />
      <Banner tone="info" className="mt-6">
        <span className="text-[0.8125rem]">{t.reminder}</span>
      </Banner>

      {failure && <FailureBanner failure={failure} onRetry={reload} className="mt-6" />}
      {!guests && !failure && (
        <p role="status" className="mt-6 text-muted">
          {a.loading}
        </p>
      )}
      {guests && guests.length === 0 && <p className="py-8 text-muted">{t.empty}</p>}
      {guests && guests.length > 0 && (
        <table
          className={cx(TABLE, 'mt-6 max-lg:block')}
          aria-label={t.tableLabel}
          aria-busy={moving}
        >
          <thead className="max-lg:hidden">
            <tr>
              {t.columns.map((column, i) => (
                <th key={column} scope="col" className={TH}>
                  {i === 6 ? <span className="sr-only">{column}</span> : column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
            {guests.map((g, i) => (
              <tr
                key={g.id}
                className="max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-1 max-lg:rounded-control max-lg:bg-stage max-lg:p-4 max-lg:[&>td]:h-auto max-lg:[&>td]:border-0 max-lg:[&>td]:p-0"
              >
                <td className={cx(TD, 'tabular-nums')}>{i + 1}</td>
                <td className={TD}>
                  {g.name}
                  {!g.description && (
                    <span className="block text-[0.75rem] text-warning">{t.noDescription}</span>
                  )}
                </td>
                <td className={TD}>{g.category ?? a.none}</td>
                <td className={TD}>
                  {!g.imageUrl ? t.monogram : g.imageValidatedAt ? t.portraitValidated : t.portrait}
                </td>
                <td className={cx(TD, 'tabular-nums')}>
                  {a.selectionsCount(formatNumber(g.selections), g.selections)}
                </td>
                <td className={cx(TD, g.isActive ? 'text-success' : 'text-muted')}>
                  {g.isActive ? a.active : a.inactive}
                </td>
                <td className={cx(TD, 'whitespace-nowrap')}>
                  <button
                    type="button"
                    className={LINK_BUTTON}
                    onClick={() => setEditing({ guest: g })}
                  >
                    <span aria-hidden="true">{a.edit}</span>
                    <span className="sr-only">{t.editSr(g.name)}</span>
                  </button>
                  <span aria-hidden="true" className="px-1.5 text-muted">
                    ·
                  </span>
                  <button
                    type="button"
                    className={cx(LINK_BUTTON, 'px-1')}
                    aria-disabled={i === 0 || moving || undefined}
                    onClick={() => i > 0 && void move(g.id, -1)}
                  >
                    <span aria-hidden="true">↑</span>
                    <span className="sr-only">{t.upSr(g.name)}</span>
                  </button>
                  <button
                    type="button"
                    className={cx(LINK_BUTTON, 'px-1')}
                    aria-disabled={i === guests.length - 1 || moving || undefined}
                    onClick={() => i < guests.length - 1 && void move(g.id, 1)}
                  >
                    <span aria-hidden="true">↓</span>
                    <span className="sr-only">{t.downSr(g.name)}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-8 max-w-[56.25rem] text-[0.875rem] text-muted">{t.note}</p>

      <GuestPanel
        open={editing !== null}
        guest={editing?.guest ?? null}
        nextOrder={(guests ?? []).reduce((max, g) => Math.max(max, g.displayOrder ?? 0), 0) + 1}
        onClose={close}
        onSaved={(message) => {
          toast.show(message)
          reload()
        }}
      />
    </>
  )
}

function GuestPanel({
  open,
  guest,
  nextOrder,
  onClose,
  onSaved,
}: {
  open: boolean
  guest: AdminGuest | null
  nextOrder: number
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const first = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<GuestForm>(() => guestForm(guest))
  const [errors, setErrors] = useState<FormErrors<keyof GuestForm>>({})
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [shown, setShown] = useState<{ open: boolean; guest: AdminGuest | null }>({ open, guest })
  if (shown.open !== open || shown.guest !== guest) {
    setShown({ open, guest })
    setForm(guestForm(guest))
    setErrors({})
    setFailure(null)
  }

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return
    const { errors: found, row } = guestRow(form, guest)
    setErrors(found)
    if (!row) return
    setPending(true)
    setFailure(null)
    // Un nouveau guest arrive en fin de galerie.
    const result = await saveRow(
      'guests',
      guest ? row : { ...row, display_order: nextOrder },
      guest?.id ?? null,
    )
    setPending(false)
    if (!result.ok) return setFailure(result.failure)
    onClose()
    onSaved(t.saved(row.artist_name))
  }

  const remove = async () => {
    if (!guest || pending) return
    setPending(true)
    const result = await deleteRow('guests', guest.id)
    setPending(false)
    if (!result.ok) return setFailure(result.failure)
    onClose()
    onSaved(t.deleted(guest.name))
  }

  const text = (key: Exclude<keyof GuestForm, 'isActive' | 'imageValidated'>) => {
    const found = errors[key]
    return {
      value: form[key],
      onChange: (e: { target: { value: string } }) => {
        // Un autre portrait doit être validé de nouveau (DEF-34).
        setForm((f) => ({
          ...f,
          [key]: e.target.value,
          ...(key === 'imageUrl' ? { imageValidated: false } : {}),
        }))
        setErrors((x) => ({ ...x, [key]: undefined }))
      },
      ...(found ? { error: a.fieldIssue[found] } : {}),
    }
  }

  return (
    <Dialog
      open={open}
      side
      onClose={onClose}
      title={guest ? t.editTitle : t.newTitle}
      closeLabel={a.close}
      initialFocus={first}
      footer={
        <>
          <Button
            size="compact"
            className="min-w-[11.25rem]"
            loading={pending}
            loadingLabel={a.loading}
            onClick={() => void save()}
          >
            {a.save}
          </Button>
          <Button variant="secondary" size="compact" className="min-w-[7.5rem]" onClick={onClose}>
            {a.cancel}
          </Button>
          {guest && guest.selections === 0 && (
            <Button variant="ghost" size="compact" onClick={() => void remove()}>
              {a.remove}
            </Button>
          )}
        </>
      }
    >
      <form noValidate onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
        <Field ref={first} label={`${t.fields.name} *`} maxLength={80} {...text('name')} />
        <Field label={t.fields.category} maxLength={40} {...text('category')} />
        <Field label={t.fields.description} maxLength={200} {...text('description')} />
        <Field label={t.fields.imageUrl} {...text('imageUrl')} />
        {isImageUrl(form.imageUrl.trim()) && (
          <img
            src={form.imageUrl.trim()}
            alt={t.fields.imagePreview(form.name || '…')}
            className="size-32 rounded-paper object-cover"
          />
        )}
        <Field
          label={t.fields.imageSource}
          help={t.fields.imageSourceHelp}
          maxLength={300}
          {...text('imageSource')}
        />
        <SwitchField
          label={t.fields.imageValidated}
          checked={form.imageValidated}
          onChange={(v) => {
            setForm((f) => ({ ...f, imageValidated: v }))
            setErrors((x) => {
              const next = { ...x }
              delete next.imageValidated
              return next
            })
          }}
        />
        <p className="-mt-2 text-[0.8125rem] text-muted">{t.fields.imageValidatedHelp}</p>
        {errors.imageValidated && (
          <p role="alert" className="text-[0.8125rem] text-warning">
            {a.fieldIssue[errors.imageValidated]}
          </p>
        )}
        <Field label={t.fields.referenceUrl} type="url" {...text('referenceUrl')} />
        <SwitchField
          label={t.fields.isActive}
          checked={form.isActive}
          onChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
        />
        {guest && guest.selections > 0 && (
          <p className="text-[0.8125rem] text-muted">
            {t.usedIn(a.selectionsCount(formatNumber(guest.selections), guest.selections))}
          </p>
        )}
        {failure && <FailureBanner failure={failure} />}
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}
