// Modération (maquette A6, RG-PSE-05, docs/moderation/termes-interdits.md) : ajouter un terme après
// l'avoir testé sur les derniers pseudos, chercher et retirer des termes. La liste ne quitte jamais
// l'administration ; un ajout ne vaut que pour les nouvelles set-lists.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { SearchField } from '../../components/ui/SearchField.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import {
  RECENT_NICKNAMES,
  TERM_CATEGORIES,
  addBlockedTerm,
  listBlockedTerms,
  normalizeTerm,
  recentNicknames,
  removeBlockedTerm,
  type AdminFailure,
  type BlockedTerm,
  type MatchMode,
} from '../../features/admin/data.ts'
import { blockedNicknames, isEmptyTerm } from '../../features/admin/termTest.ts'
import { cx } from '../../lib/cx.ts'
import { formatDate, formatNumber } from '../../lib/format.ts'
import { a } from './messages.fr.ts'
import { FailureBanner, LINK_BUTTON, PageHeader, PillSelect, TABLE, TD, TH } from './ui.tsx'

const t = a.moderation
const MODES: MatchMode[] = ['word', 'substring']
const LIST_PAGE = 50

const categoryLabel = (category: string | null) =>
  category ? (t.categories[category] ?? category) : '—'

/** Recherche sans accents ni casse dans le terme. */
const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function ModerationPage() {
  const toast = useToast()
  const [terms, setTerms] = useState<BlockedTerm[] | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [version, setVersion] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [page, setPage] = useState(0)
  const [removing, setRemoving] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void listBlockedTerms().then((result) => {
      if (!active) return
      if (result.ok) {
        setTerms(result.value)
        setFailure(null)
      } else setFailure(result.failure)
    })
    return () => {
      active = false
    }
  }, [version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])

  const filtered = useMemo(() => {
    const needle = fold(search.trim())
    return (terms ?? []).filter(
      (term) =>
        (category === 'all' || term.category === category) &&
        (!needle || fold(term.term).includes(needle)),
    )
  }, [terms, search, category])

  const pages = Math.max(1, Math.ceil(filtered.length / LIST_PAGE))
  const current = Math.min(page, pages - 1)
  const visible = filtered.slice(current * LIST_PAGE, (current + 1) * LIST_PAGE)
  const categories = useMemo(
    () => [
      ...new Set([
        ...TERM_CATEGORIES,
        ...(terms ?? []).flatMap((x) => (x.category ? [x.category] : [])),
      ]),
    ],
    [terms],
  )

  const remove = async (term: string) => {
    if (removing) return
    setRemoving(term)
    const result = await removeBlockedTerm(term)
    setRemoving(null)
    if (!result.ok) {
      setFailure(result.failure)
      return
    }
    toast.show(t.removed_toast(term))
    reload()
  }

  return (
    <>
      <PageHeader title={t.title} />
      <div className="mt-6 grid gap-8 xl:grid-cols-[27.5rem_minmax(0,1fr)]">
        <AddTerm
          onAdded={(term) => {
            toast.show(t.added_toast(term))
            reload()
          }}
        />

        <section aria-labelledby="liste-termes">
          <h2 id="liste-termes" className="sr-only">
            {t.tableLabel}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-full md:w-[18.75rem]">
              <SearchField
                label={t.search}
                placeholder={t.search}
                value={search}
                onChange={(value) => {
                  setSearch(value)
                  setPage(0)
                }}
                {...(terms ? { resultCount: filtered.length } : {})}
              />
            </div>
            <PillSelect
              label={t.categoryFilter}
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPage(0)
              }}
            >
              <option value="all">{t.allCategories}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </PillSelect>
          </div>

          {failure && <FailureBanner failure={failure} onRetry={reload} className="mt-6" />}

          {terms === null && !failure && (
            <p role="status" className="py-8 text-muted">
              {a.loading}
            </p>
          )}
          {terms && filtered.length === 0 && <p className="py-8 text-muted">{t.empty}</p>}
          {terms && filtered.length > 0 && (
            <>
              <table className={cx(TABLE, 'mt-6')} aria-label={t.tableLabel}>
                <thead>
                  <tr>
                    {t.columns.map((column, i) => (
                      <th key={column} scope="col" className={cx(TH, i === 3 && 'max-md:hidden')}>
                        {i === 4 ? <span className="sr-only">{column}</span> : column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((term) => (
                    <tr key={term.term}>
                      <td className={cx(TD, 'break-all')}>{term.term}</td>
                      <td className={TD}>{t.modesShort[term.mode]}</td>
                      <td className={TD}>{categoryLabel(term.category)}</td>
                      <td className={cx(TD, 'tabular-nums max-md:hidden')}>
                        {formatDate(term.createdAt)}
                      </td>
                      <td className={cx(TD, 'pr-0 text-right')}>
                        <button
                          type="button"
                          className={LINK_BUTTON}
                          aria-disabled={removing !== null || undefined}
                          onClick={() => void remove(term.term)}
                        >
                          <span aria-hidden="true">{t.remove}</span>
                          <span className="sr-only">{t.removeSr(term.term)}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-[0.875rem]">
                <p className="text-muted tabular-nums">
                  {a.range(
                    formatNumber(current * LIST_PAGE + 1),
                    formatNumber(current * LIST_PAGE + visible.length),
                    formatNumber(filtered.length),
                  )}
                </p>
                {pages > 1 && (
                  <div className="flex gap-4">
                    <button
                      type="button"
                      className={LINK_BUTTON}
                      aria-disabled={current === 0}
                      onClick={() => current > 0 && setPage(current - 1)}
                    >
                      {a.previous}
                    </button>
                    <button
                      type="button"
                      className={LINK_BUTTON}
                      aria-disabled={current >= pages - 1}
                      onClick={() => current < pages - 1 && setPage(current + 1)}
                    >
                      {a.next}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  )
}

type TestResult = { hits: string[]; sample: number } | { failure: AdminFailure }

function AddTerm({ onAdded }: { onAdded: (term: string) => void }) {
  const [term, setTerm] = useState('')
  const [mode, setMode] = useState<MatchMode>('word')
  const [category, setCategory] = useState<string>(TERM_CATEGORIES[0])
  const [error, setError] = useState<string | null>(null)
  const [test, setTest] = useState<TestResult | null>(null)
  const [testing, setTesting] = useState(false)
  const [adding, setAdding] = useState(false)
  const [failure, setFailure] = useState<AdminFailure | null>(null)

  /** Message d'erreur du champ, ou null si la base accepterait le terme. */
  const termError = (value: string): string | null => {
    if (!value) return t.termRequired
    if (isEmptyTerm(value, mode)) return t.termEmpty
    return null
  }

  const runTest = async () => {
    if (testing) return
    const invalid = termError(normalizeTerm(term))
    if (invalid) {
      setError(invalid)
      return
    }
    setTesting(true)
    const result = await recentNicknames()
    setTesting(false)
    setTest(
      result.ok
        ? { hits: blockedNicknames(result.value, term, mode), sample: result.value.length }
        : { failure: result.failure },
    )
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (adding) return
    const value = normalizeTerm(term)
    const invalid = termError(value)
    if (invalid) {
      setError(invalid)
      return
    }
    setAdding(true)
    setFailure(null)
    const result = await addBlockedTerm({ term: value, mode, category })
    setAdding(false)
    if (!result.ok) {
      setFailure(result.failure)
      return
    }
    setTerm('')
    setTest(null)
    onAdded(value)
  }

  return (
    <section aria-labelledby="ajouter-terme" className="self-start rounded-paper bg-stage p-6">
      <h2 id="ajouter-terme" className="font-display text-[2rem] leading-none font-black uppercase">
        {t.addTitle}
      </h2>
      <form noValidate onSubmit={(e) => void submit(e)} className="mt-5 flex flex-col gap-5">
        <Field
          label={t.term}
          value={term}
          maxLength={60}
          autoComplete="off"
          spellCheck={false}
          {...(error ? { error } : {})}
          onChange={(e) => {
            setTerm(e.target.value)
            setError(null)
            // Un test ne vaut que pour le terme et le mode testés.
            setTest(null)
          }}
        />
        <fieldset>
          <legend className="font-semibold">{t.mode}</legend>
          <div className="mt-2 flex flex-col gap-1">
            {MODES.map((value) => (
              <label key={value} className="flex min-h-9 cursor-pointer items-center gap-3">
                <input
                  type="radio"
                  name="mode"
                  value={value}
                  checked={mode === value}
                  onChange={() => {
                    setMode(value)
                    setError(null)
                    setTest(null)
                  }}
                  className="size-5 accent-signal"
                />
                {t.modes[value]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-2">
          <label htmlFor="terme-categorie" className="font-semibold">
            {t.category}
          </label>
          <select
            id="terme-categorie"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-12 rounded-control border border-concrete bg-concrete px-4 text-paper focus:border-paper"
          >
            {TERM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>
        </div>

        <div aria-live="polite">
          {test && 'failure' in test && <FailureBanner failure={test.failure} />}
          {test && 'hits' in test && (
            <div
              className={cx(
                'rounded-control border p-4 text-[0.875rem]',
                test.hits.length > 0 ? 'border-warning' : 'border-concrete',
              )}
            >
              <p className="text-[0.75rem] font-semibold tracking-[0.08em] text-muted uppercase">
                {t.testTitle(test.sample || RECENT_NICKNAMES)}
              </p>
              {test.hits.length === 0 ? (
                <p className="mt-2">{t.testNone}</p>
              ) : (
                <>
                  <p className="mt-2 flex gap-2 font-semibold text-warning">
                    <Icon name="alert" className="mt-0.5 shrink-0" />
                    {t.testHits(test.hits.length)}
                  </p>
                  <p className="mt-1 break-words">{test.hits.join(', ')}</p>
                  <p className="mt-3 text-muted">{t.testAdvice}</p>
                </>
              )}
            </div>
          )}
        </div>

        {failure && <FailureBanner failure={failure} />}

        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
          <Button
            variant="secondary"
            size="compact"
            loading={testing}
            loadingLabel={t.testing}
            onClick={() => void runTest()}
          >
            {t.test}
          </Button>
          <Button type="submit" size="compact" loading={adding} loadingLabel={t.adding}>
            {t.add}
          </Button>
        </div>
        <p className="text-[0.8125rem] text-muted">{t.note}</p>
      </form>
    </section>
  )
}
