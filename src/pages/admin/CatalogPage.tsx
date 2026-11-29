// Catalogue (maquette A3, RG-CAT-01 à 05) : morceaux et projets, recherche et filtres, panneau
// d'édition sur le côté. Un titre déjà choisi ne se supprime pas : on le désactive, il quitte le
// catalogue public et les set-lists déposées ne changent pas.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { SearchField } from '../../components/ui/SearchField.tsx'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import {
  PROJECT_TYPES,
  TRACK_TYPES,
  deleteRow,
  listProjects,
  listTracks,
  projectForm,
  projectRow,
  saveRow,
  trackForm,
  trackRow,
  type AdminProject,
  type AdminTrack,
  type FormErrors,
  type ProjectForm,
  type TrackForm,
  type TrackType,
} from '../../features/admin/catalog.ts'
import type { AdminFailure } from '../../features/admin/data.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber } from '../../lib/format.ts'
import { ImportDialog } from './ImportDialog.tsx'
import { a } from './messages.fr.ts'
import {
  FailureBanner,
  LINK_BUTTON,
  PageHeader,
  PillSelect,
  SelectField,
  SwitchField,
  TABLE,
  TD,
  TH,
} from './ui.tsx'

const t = a.catalog
const TABS_ID = 'catalogue'
type Tab = 'titres' | 'projets'
type ActiveFilter = 'all' | 'active' | 'inactive'

/** Recherche sans accents ni casse. */
const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

type Data = { tracks: AdminTrack[]; projects: AdminProject[] }
type Editing =
  { kind: 'track'; track: AdminTrack | null } | { kind: 'project'; project: AdminProject | null }

export function CatalogPage() {
  const toast = useToast()
  const [data, setData] = useState<Data | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [version, setVersion] = useState(0)
  const [importing, setImporting] = useState(false)
  const [tab, setTab] = useState<Tab>('titres')
  const [search, setSearch] = useState('')
  const [project, setProject] = useState('all')
  const [type, setType] = useState<'all' | TrackType>('all')
  const [active, setActive] = useState<ActiveFilter>('all')
  const [editing, setEditing] = useState<Editing | null>(null)

  useEffect(() => {
    let alive = true
    void Promise.all([listTracks(), listProjects()]).then(([tracks, projects]) => {
      if (!alive) return
      if (tracks.ok && projects.ok) {
        setData({ tracks: tracks.value, projects: projects.value })
        setFailure(null)
      } else setFailure(!tracks.ok ? tracks.failure : !projects.ok ? projects.failure : 'unknown')
    })
    return () => {
      alive = false
    }
  }, [version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const close = useCallback(() => setEditing(null), [])

  const projectName = useMemo(
    () => new Map((data?.projects ?? []).map((p) => [p.id, p.name])),
    [data],
  )

  const tracks = useMemo(() => {
    const needle = fold(search.trim())
    return (data?.tracks ?? []).filter(
      (tr) =>
        (!needle || fold(tr.title).includes(needle)) &&
        (project === 'all' ||
          (project === 'none' ? tr.projectId === null : String(tr.projectId) === project)) &&
        (type === 'all' || tr.type === type) &&
        (active === 'all' || tr.isActive === (active === 'active')),
    )
  }, [data, search, project, type, active])

  const tracksPerProject = useMemo(() => {
    const m = new Map<number, number>()
    for (const tr of data?.tracks ?? [])
      if (tr.projectId !== null) m.set(tr.projectId, (m.get(tr.projectId) ?? 0) + 1)
    return m
  }, [data])

  const onSaved = (message: string) => {
    toast.show(message)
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
            onClick={() =>
              setEditing(
                tab === 'titres'
                  ? { kind: 'track', track: null }
                  : { kind: 'project', project: null },
              )
            }
          >
            {tab === 'titres' ? t.addTrack : t.addProject}
          </Button>
        }
      />

      {failure && <FailureBanner failure={failure} onRetry={reload} className="mt-6" />}
      {!data && !failure && (
        <p role="status" className="mt-6 text-muted">
          {a.loading}
        </p>
      )}

      {data && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <Tabs
              className="min-w-0 flex-1"
              label={t.tabs}
              idPrefix={TABS_ID}
              tabs={[
                { id: 'titres', label: t.tracksTab(data.tracks.length) },
                { id: 'projets', label: t.projectsTab(data.projects.length) },
              ]}
              selected={tab}
              onSelect={(id) => setTab(id as Tab)}
            />
            {/* Import CSV des titres et des projets (maquette A3b). */}
            <button type="button" className={LINK_BUTTON} onClick={() => setImporting(true)}>
              {a.importCsv.open}
            </button>
          </div>
          <div role="tabpanel" id={panelId(TABS_ID, tab)} aria-labelledby={tabId(TABS_ID, tab)}>
            {tab === 'titres' ? (
              <>
                <div className="mt-6 flex flex-wrap items-center gap-2">
                  <div className="w-full md:w-[20rem]">
                    <SearchField
                      label={t.search}
                      placeholder={t.search}
                      value={search}
                      onChange={setSearch}
                      resultCount={tracks.length}
                    />
                  </div>
                  <PillSelect
                    label={t.projectFilter}
                    value={project}
                    onChange={(e) => setProject(e.target.value)}
                  >
                    <option value="all">{t.allProjects}</option>
                    {data.projects.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name}
                      </option>
                    ))}
                    <option value="none">{t.noProject}</option>
                  </PillSelect>
                  <PillSelect
                    label={t.typeFilter}
                    value={type}
                    onChange={(e) => setType(e.target.value as 'all' | TrackType)}
                  >
                    <option value="all">{t.allTypes}</option>
                    {TRACK_TYPES.map((v) => (
                      <option key={v} value={v}>
                        {t.trackTypes[v]}
                      </option>
                    ))}
                  </PillSelect>
                  <PillSelect
                    label={t.activeFilter}
                    value={active}
                    onChange={(e) => setActive(e.target.value as ActiveFilter)}
                  >
                    <option value="all">{t.activeAll}</option>
                    <option value="active">{t.activeOnly}</option>
                    <option value="inactive">{t.inactiveOnly}</option>
                  </PillSelect>
                </div>
                {tracks.length === 0 ? (
                  <p className="py-8 text-muted">{t.empty}</p>
                ) : (
                  <table className={cx(TABLE, 'mt-6 max-lg:block')} aria-label={t.tracksLabel}>
                    <thead className="max-lg:hidden">
                      <tr>
                        {t.trackColumns.map((column, i) => (
                          <th key={column} scope="col" className={TH}>
                            {i === 7 ? <span className="sr-only">{column}</span> : column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
                      {tracks.map((tr) => (
                        <tr
                          key={tr.id}
                          className="max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-1 max-lg:rounded-control max-lg:bg-stage max-lg:p-4 max-lg:[&>td]:h-auto max-lg:[&>td]:border-0 max-lg:[&>td]:p-0"
                        >
                          <td className={cx(TD, 'tabular-nums text-muted')}>{tr.id}</td>
                          <td className={cx(TD, 'uppercase')}>{tr.title}</td>
                          <td className={TD}>
                            {tr.projectId === null
                              ? t.noProject
                              : (projectName.get(tr.projectId) ?? a.none)}
                          </td>
                          <td className={TD}>{t.trackTypes[tr.type]}</td>
                          <td className={TD}>{tr.featuredArtists ?? a.none}</td>
                          <td className={cx(TD, 'tabular-nums')}>{tr.year ?? a.none}</td>
                          <td className={cx(TD, tr.isActive ? 'text-success' : 'text-muted')}>
                            {tr.isActive ? a.active : a.inactive}
                          </td>
                          <td className={TD}>
                            <button
                              type="button"
                              className={LINK_BUTTON}
                              onClick={() => setEditing({ kind: 'track', track: tr })}
                            >
                              <span aria-hidden="true">{a.edit}</span>
                              <span className="sr-only">{t.editSr(tr.title)}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            ) : (
              <table className={cx(TABLE, 'mt-6')} aria-label={t.projectsLabel}>
                <thead>
                  <tr>
                    {t.projectColumns.map((column, i) => (
                      <th key={column} scope="col" className={cx(TH, i === 2 && 'max-md:hidden')}>
                        {i === 5 ? <span className="sr-only">{column}</span> : column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.projects.map((p) => (
                    <tr key={p.id}>
                      <td className={TD}>{p.name}</td>
                      <td className={TD}>{t.projectTypes[p.type]}</td>
                      <td className={cx(TD, 'tabular-nums max-md:hidden')}>{p.year ?? a.none}</td>
                      <td className={cx(TD, 'tabular-nums')}>{tracksPerProject.get(p.id) ?? 0}</td>
                      <td className={cx(TD, p.isActive ? 'text-success' : 'text-muted')}>
                        {p.isActive ? a.active : a.inactive}
                      </td>
                      <td className={TD}>
                        <button
                          type="button"
                          className={LINK_BUTTON}
                          onClick={() => setEditing({ kind: 'project', project: p })}
                        >
                          <span aria-hidden="true">{a.edit}</span>
                          <span className="sr-only">{t.editSr(p.name)}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      <TrackPanel
        open={editing?.kind === 'track'}
        track={editing?.kind === 'track' ? editing.track : null}
        projects={data?.projects ?? []}
        onClose={close}
        onSaved={onSaved}
      />
      <ProjectPanel
        open={editing?.kind === 'project'}
        project={editing?.kind === 'project' ? editing.project : null}
        onClose={close}
        onSaved={onSaved}
      />
      <ImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        onImported={(message) => {
          setImporting(false)
          onSaved(message)
        }}
      />
    </>
  )
}

/** Message d'un champ refusé, ou rien. */
function issue<K extends string>(errors: FormErrors<K>, key: K): { error: string } | object {
  const found = errors[key]
  return found ? { error: a.fieldIssue[found] } : {}
}

function TrackPanel({
  open,
  track,
  projects,
  onClose,
  onSaved,
}: {
  open: boolean
  track: AdminTrack | null
  projects: AdminProject[]
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const first = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<TrackForm>(() => trackForm(track))
  const [errors, setErrors] = useState<FormErrors<keyof TrackForm>>({})
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  // Nouveau titre visé : le formulaire repart de ses valeurs (mise à jour pendant le rendu).
  const [shown, setShown] = useState<{ open: boolean; track: AdminTrack | null }>({ open, track })
  if (shown.open !== open || shown.track !== track) {
    setShown({ open, track })
    setForm(trackForm(track))
    setErrors({})
    setFailure(null)
  }

  const set = <K extends keyof TrackForm>(key: K, value: TrackForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return
    const { errors: found, row } = trackRow(form)
    setErrors(found)
    if (!row) return
    setPending(true)
    setFailure(null)
    const result = await saveRow('tracks', row, track?.id ?? null)
    setPending(false)
    if (!result.ok) return setFailure(result.failure)
    onClose()
    onSaved(t.saved(row.title))
  }

  const remove = async () => {
    if (!track || pending) return
    setPending(true)
    const result = await deleteRow('tracks', track.id)
    setPending(false)
    if (!result.ok) return setFailure(result.failure)
    onClose()
    onSaved(t.deleted(track.title))
  }

  const text = (key: Exclude<keyof TrackForm, 'isActive' | 'type' | 'projectId'>) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => set(key, e.target.value),
    ...issue(errors, key),
  })

  return (
    <Dialog
      open={open}
      side
      onClose={onClose}
      title={track ? t.editTrack : t.newTrack}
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
          {track && track.selections === 0 && (
            <Button variant="ghost" size="compact" onClick={() => void remove()}>
              {a.remove}
            </Button>
          )}
        </>
      }
    >
      <form noValidate onSubmit={(e) => void save(e)} className="grid grid-cols-2 gap-4">
        <Field
          ref={first}
          label={`${t.fields.title} *`}
          maxLength={120}
          className="col-span-2"
          {...text('title')}
        />
        <SelectField
          label={t.fields.project}
          className="col-span-2"
          value={form.projectId}
          onChange={(e) => set('projectId', e.target.value)}
        >
          <option value="">{t.noProject}</option>
          {projects.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={`${t.fields.type} *`}
          className="col-span-2"
          value={form.type}
          onChange={(e) => set('type', e.target.value as TrackType)}
        >
          {TRACK_TYPES.map((v) => (
            <option key={v} value={v}>
              {t.trackTypes[v]}
            </option>
          ))}
        </SelectField>
        <Field
          label={t.fields.featuredArtists}
          maxLength={160}
          className="col-span-2"
          {...text('featuredArtists')}
        />
        <Field label={t.fields.year} inputMode="numeric" {...text('year')} />
        <Field label={t.fields.durationS} inputMode="numeric" {...text('durationS')} />
        <Field label={t.fields.coverUrl} type="url" className="col-span-2" {...text('coverUrl')} />
        <Field label={t.fields.displayOrder} inputMode="numeric" {...text('displayOrder')} />
        <SwitchField
          label={t.fields.isActive}
          className="self-end"
          checked={form.isActive}
          onChange={(v) => set('isActive', v)}
        />
        {track && (
          <p className="col-span-2 text-[0.8125rem] text-muted">
            {track.selections > 0
              ? t.usedIn(a.selectionsCount(formatNumber(track.selections), track.selections))
              : t.unused}
          </p>
        )}
        {failure && <FailureBanner failure={failure} className="col-span-2" />}
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}

function ProjectPanel({
  open,
  project,
  onClose,
  onSaved,
}: {
  open: boolean
  project: AdminProject | null
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const first = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<ProjectForm>(() => projectForm(project))
  const [errors, setErrors] = useState<FormErrors<keyof ProjectForm>>({})
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [shown, setShown] = useState<{ open: boolean; project: AdminProject | null }>({
    open,
    project,
  })
  if (shown.open !== open || shown.project !== project) {
    setShown({ open, project })
    setForm(projectForm(project))
    setErrors({})
    setFailure(null)
  }

  const set = <K extends keyof ProjectForm>(key: K, value: ProjectForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return
    const { errors: found, row } = projectRow(form)
    setErrors(found)
    if (!row) return
    setPending(true)
    setFailure(null)
    const result = await saveRow('projects', row, project?.id ?? null)
    setPending(false)
    if (!result.ok) return setFailure(result.failure)
    onClose()
    onSaved(t.saved(row.name))
  }

  const remove = async () => {
    if (!project || pending) return
    setPending(true)
    const result = await deleteRow('projects', project.id)
    setPending(false)
    if (!result.ok) return setFailure(result.failure)
    onClose()
    onSaved(t.deleted(project.name))
  }

  const text = (key: 'name' | 'year' | 'coverUrl' | 'displayOrder') => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => set(key, e.target.value),
    ...issue(errors, key),
  })

  return (
    <Dialog
      open={open}
      side
      onClose={onClose}
      title={project ? t.editProject : t.newProject}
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
          {project && (
            <Button variant="ghost" size="compact" onClick={() => void remove()}>
              {a.remove}
            </Button>
          )}
        </>
      }
    >
      <form noValidate onSubmit={(e) => void save(e)} className="grid grid-cols-2 gap-4">
        <Field
          ref={first}
          label={`${t.fields.name} *`}
          maxLength={120}
          className="col-span-2"
          {...text('name')}
        />
        <SelectField
          label={`${t.fields.type} *`}
          className="col-span-2"
          value={form.type}
          onChange={(e) => set('type', e.target.value as ProjectForm['type'])}
        >
          {PROJECT_TYPES.map((v) => (
            <option key={v} value={v}>
              {t.projectTypes[v]}
            </option>
          ))}
        </SelectField>
        <Field label={t.fields.year} inputMode="numeric" {...text('year')} />
        <Field label={t.fields.displayOrder} inputMode="numeric" {...text('displayOrder')} />
        <Field label={t.fields.coverUrl} type="url" className="col-span-2" {...text('coverUrl')} />
        <SwitchField
          label={t.fields.isActive}
          checked={form.isActive}
          onChange={(v) => set('isActive', v)}
        />
        <p className="col-span-2 text-[0.8125rem] text-muted">{t.projectNote}</p>
        {failure && <FailureBanner failure={failure} className="col-span-2" />}
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}
