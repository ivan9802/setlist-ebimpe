// Surveillance des quotas Cloudflare et Supabase (docs/finops/monitoring-architecture.md, DEF-37).
// Lancé par .github/workflows/finops.yml. Lecture seule : aucune donnée métier, aucune requête au
// Worker ni à la base. Les jetons ne sont jamais écrits dans le rapport ni dans les issues.
//
//   node scripts/finops/finops.ts                         contrôle selon le calendrier (auto)
//   node scripts/finops/finops.ts --rapport hebdo         contrôle forcé (hebdo ou quotidien)
//   node scripts/finops/finops.ts --garde-test-de-charge  échoue pendant une période de pic
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export type Config = {
  pics: { debut: string; fin: string; motif: string }[]
  heureRapportUtc: number
  seuils: { attention: number; critique: number; urgent: number }
  projectionMinHeures: number
  releveMaxJours: number
  quotas: {
    workersRequetesJour: number
    workersCpuMsParRequete: number
    workersSousRequetesParRequete: number
    supabaseEgressGo: number
    supabaseEgressCacheGo: number
    supabaseBaseMo: number
    supabaseStorageMo: number
    supabaseMau: number
  }
  workers: Record<string, string>
}

export const NIVEAUX = ['normal', 'attention', 'critique', 'urgent'] as const
export type Niveau = (typeof NIVEAUX)[number]
export type Rapport = 'hebdo' | 'quotidien' | 'horaire'
export type Mode = 'auto' | 'intensif' | 'normal'

const HEURE_MS = 3_600_000
const JOUR_MS = 24 * HEURE_MS

export function niveauDe(pourcent: number, seuils: Config['seuils']): Niveau {
  if (pourcent >= seuils.urgent) return 'urgent'
  if (pourcent >= seuils.critique) return 'critique'
  if (pourcent >= seuils.attention) return 'attention'
  return 'normal'
}

const rang = (n: Niveau): number => NIVEAUX.indexOf(n)
const pire = (a: Niveau, b: Niveau): Niveau => (rang(a) >= rang(b) ? a : b)
const jourUtc = (d: Date): string => d.toISOString().slice(0, 10)

export function enPic(maintenant: Date, pics: Config['pics']): boolean {
  const jour = jourUtc(maintenant)
  return pics.some((p) => p.debut <= jour && jour <= p.fin)
}

/**
 * Faut-il contrôler maintenant, et avec quel rapport ? Le workflow tourne chaque heure : hors pic,
 * seul le passage du lundi à l'heure du rapport travaille ; en pic, chaque passage contrôle le quota
 * du jour (il peut s'épuiser en quelques heures) et celui de l'heure du rapport publie le bilan.
 */
export function planifier(maintenant: Date, mode: Mode, config: Config): Rapport | null {
  const intensif = mode === 'intensif' || (mode === 'auto' && enPic(maintenant, config.pics))
  const heureDuRapport = maintenant.getUTCHours() === config.heureRapportUtc
  if (intensif) return heureDuRapport ? 'quotidien' : 'horaire'
  return heureDuRapport && maintenant.getUTCDay() === 1 ? 'hebdo' : null
}

/** Consommation projetée en fin de période, au rythme observé ; null trop tôt dans la période. */
export function projeter(
  valeur: number,
  debut: Date,
  fin: Date,
  maintenant: Date,
  minHeures: number,
): number | null {
  const ecoule = maintenant.getTime() - debut.getTime()
  const total = fin.getTime() - debut.getTime()
  if (ecoule < minHeures * HEURE_MS || total <= 0) return null
  return ecoule >= total ? valeur : (valeur * total) / ecoule
}

export type Indicateur = {
  cle: string
  service: 'Cloudflare' | 'Supabase' | 'FinOps'
  ressource: string
  valeur: number | null
  unite: string
  quota: number | null
  pourcent: number | null
  /** Pourcentage atteint en fin de période au rythme actuel (vitesse de consommation). */
  pourcentProjete: number | null
  precedent: number | null
  niveau: Niveau
  base: 'observé' | 'prévisionnel' | 'absolu'
  action: string
  detail?: string
}

type Mesure = Omit<Indicateur, 'pourcent' | 'pourcentProjete' | 'niveau' | 'base'> & {
  projete?: number | null
}

export function evaluer(m: Mesure, seuils: Config['seuils']): Indicateur {
  const { projete = null, ...reste } = m
  if (m.quota === null || m.valeur === null) {
    return { ...reste, pourcent: null, pourcentProjete: null, niveau: 'normal', base: 'absolu' }
  }
  const pourcent = (100 * m.valeur) / m.quota
  const pourcentProjete = projete === null ? null : (100 * projete) / m.quota
  const observe = niveauDe(pourcent, seuils)
  const prevu = pourcentProjete === null ? 'normal' : niveauDe(pourcentProjete, seuils)
  return {
    ...reste,
    pourcent,
    pourcentProjete,
    niveau: pire(observe, prevu),
    base: rang(prevu) > rang(observe) ? 'prévisionnel' : 'observé',
  }
}

// --- Cloudflare : API GraphQL Analytics, jeu workersInvocationsAdaptive ------------------------

export type JourWorkers = {
  jour: string
  parScript: Record<
    string,
    { requetes: number; sousRequetes: number; erreurs: number; cpuP99Ms: number }
  >
}

type LigneGraphql = {
  sum: { requests: number; subrequests: number; errors: number }
  quantiles: { cpuTimeP99: number }
  dimensions: { scriptName: string }
}

/** Fenêtres UTC : j0 = aujourd'hui jusqu'à maintenant, j1 = hier, … j14. */
export function requeteGraphql(maintenant: Date, jours = 15): string {
  const minuit = Date.UTC(
    maintenant.getUTCFullYear(),
    maintenant.getUTCMonth(),
    maintenant.getUTCDate(),
  )
  const blocs = Array.from({ length: jours }, (_, i) => {
    const debut = new Date(minuit - i * JOUR_MS).toISOString()
    const fin =
      i === 0 ? maintenant.toISOString() : new Date(minuit - (i - 1) * JOUR_MS - 1000).toISOString()
    return `j${i}: workersInvocationsAdaptive(limit: 100, filter: { datetime_geq: "${debut}", datetime_leq: "${fin}" }) { sum { requests subrequests errors } quantiles { cpuTimeP99 } dimensions { scriptName } }`
  })
  return `query ($compte: String!) { viewer { accounts(filter: { accountTag: $compte }) { ${blocs.join(' ')} } } }`
}

export function lireGraphql(reponse: unknown, maintenant: Date): JourWorkers[] {
  const r = reponse as {
    data?: { viewer?: { accounts?: Record<string, LigneGraphql[]>[] } }
    errors?: unknown[]
  }
  if (r.errors?.length)
    throw new Error(`GraphQL Cloudflare : ${JSON.stringify(r.errors).slice(0, 200)}`)
  const compte = r.data?.viewer?.accounts?.[0]
  if (!compte)
    throw new Error('GraphQL Cloudflare : compte introuvable (identifiant ou droits du jeton)')
  const jours: JourWorkers[] = []
  for (let i = 0; `j${i}` in compte; i++) {
    const parScript: JourWorkers['parScript'] = {}
    for (const l of compte[`j${i}`] ?? []) {
      parScript[l.dimensions.scriptName] = {
        requetes: l.sum.requests,
        sousRequetes: l.sum.subrequests,
        erreurs: l.sum.errors,
        // cpuTimeP99 est en microsecondes.
        cpuP99Ms: l.quantiles.cpuTimeP99 / 1000,
      }
    }
    jours.push({ jour: jourUtc(new Date(maintenant.getTime() - i * JOUR_MS)), parScript })
  }
  return jours
}

const totalRequetes = (j: JourWorkers | undefined): number =>
  Object.values(j?.parScript ?? {}).reduce((s, x) => s + x.requetes, 0)

export function indicateursWorkers(
  jours: JourWorkers[],
  maintenant: Date,
  config: Config,
): Indicateur[] {
  const aujourdhui = jours[0]
  const minuit = new Date(`${jourUtc(maintenant)}T00:00:00Z`)
  const requetes = totalRequetes(aujourdhui)
  const parEnv = Object.entries(aujourdhui?.parScript ?? {})
    .map(([nom, x]) => `${config.workers[nom] ?? 'autre'} (${nom}) : ${x.requetes}`)
    .join(' ; ')
  const cpu = Object.entries(aujourdhui?.parScript ?? {}).sort(
    (a, b) => b[1].cpuP99Ms - a[1].cpuP99Ms,
  )[0]
  return [
    evaluer(
      {
        cle: 'cloudflare-requetes-jour',
        service: 'Cloudflare',
        ressource: 'Requêtes Workers du jour (compte entier, remise à zéro à minuit UTC)',
        valeur: requetes,
        unite: 'requêtes',
        quota: config.quotas.workersRequetesJour,
        projete: projeter(
          requetes,
          minuit,
          new Date(minuit.getTime() + JOUR_MS),
          maintenant,
          config.projectionMinHeures,
        ),
        precedent: jours[1] ? totalRequetes(jours[1]) : null,
        action:
          'Suspendre tout test de charge ; vérifier dans Workers Analytics la route en tête (relecture des résultats, aperçus /t/) ; au-delà du quota, /api/* et /t/* échouent jusqu’à minuit UTC (erreur 1027).',
        ...(parEnv ? { detail: parEnv } : {}),
      },
      config.seuils,
    ),
    evaluer(
      {
        cle: 'cloudflare-cpu-p99',
        service: 'Cloudflare',
        ressource: `CPU P99 par requête, Worker le plus lourd${cpu ? ` (${cpu[0]})` : ''}`,
        valeur: cpu ? cpu[1].cpuP99Ms : null,
        unite: 'ms',
        quota: config.quotas.workersCpuMsParRequete,
        precedent: null,
        action:
          'Au-delà de 10 ms, la requête échoue (erreur 1102) : chercher la route coûteuse dans Workers Analytics, état exceededCpu.',
      },
      config.seuils,
    ),
  ]
}

// --- Supabase : relevé manuel (pas d'API de métriques sur l'offre Free) -------------------------

export type Releve = {
  date: string
  debutPeriode: string
  finPeriode: string
  egressGo: number
  egressCacheGo: number
  baseMo: number
  storageMo: number
  mau: number
}

export function lireReleve(texte: string | undefined): Releve | null {
  if (!texte?.trim()) return null
  const r = JSON.parse(texte) as Record<string, unknown>
  const dates = ['date', 'debutPeriode', 'finPeriode'] as const
  const nombres = ['egressGo', 'egressCacheGo', 'baseMo', 'storageMo', 'mau'] as const
  for (const k of dates) {
    if (typeof r[k] !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r[k]))
      throw new Error(`Relevé Supabase : ${k} attendu au format AAAA-MM-JJ`)
  }
  for (const k of nombres) {
    if (typeof r[k] !== 'number' || !Number.isFinite(r[k]) || r[k] < 0)
      throw new Error(`Relevé Supabase : ${k} doit être un nombre positif`)
  }
  return r as unknown as Releve
}

export function indicateursSupabase(
  releve: Releve | null,
  maintenant: Date,
  config: Config,
): Indicateur[] {
  const q = config.quotas
  const s = config.seuils
  if (!releve) {
    return [
      {
        cle: 'supabase-releve',
        service: 'Supabase',
        ressource: 'Relevé de la page Usage (production)',
        valeur: null,
        unite: '',
        quota: null,
        pourcent: null,
        pourcentProjete: null,
        precedent: null,
        niveau: 'attention',
        base: 'absolu',
        action:
          'Aucun relevé : le saisir dans la variable FINOPS_SUPABASE_RELEVE (docs/finops/runbook.md §2).',
      },
    ]
  }
  const age = (maintenant.getTime() - Date.parse(`${releve.date}T00:00:00Z`)) / JOUR_MS
  const debut = new Date(`${releve.debutPeriode}T00:00:00Z`)
  const fin = new Date(`${releve.finPeriode}T00:00:00Z`)
  const aLaDate = new Date(`${releve.date}T23:59:59Z`)
  const proj = (v: number): number | null => projeter(v, debut, fin, aLaDate, 24)
  const egressAction =
    'Chercher les images de Storage les plus lues et leur poids ; les servir depuis les fichiers statiques (docs/finops/strategie-optimisation.md, O-4).'
  return [
    ...(age > config.releveMaxJours
      ? [
          {
            cle: 'supabase-releve',
            service: 'Supabase' as const,
            ressource: 'Relevé de la page Usage (production)',
            valeur: Math.floor(age),
            unite: 'jours',
            quota: null,
            pourcent: null,
            pourcentProjete: null,
            precedent: null,
            niveau: 'attention' as const,
            base: 'absolu' as const,
            action: `Dernier relevé du ${releve.date} : le mettre à jour (docs/finops/runbook.md §2).`,
          },
        ]
      : []),
    evaluer(
      {
        cle: 'supabase-egress',
        service: 'Supabase',
        ressource: 'Sortie (egress), mois de facturation',
        valeur: releve.egressGo,
        unite: 'Go',
        quota: q.supabaseEgressGo,
        projete: proj(releve.egressGo),
        precedent: null,
        action: egressAction,
      },
      s,
    ),
    evaluer(
      {
        cle: 'supabase-egress-cache',
        service: 'Supabase',
        ressource: 'Sortie en cache, mois de facturation',
        valeur: releve.egressCacheGo,
        unite: 'Go',
        quota: q.supabaseEgressCacheGo,
        projete: proj(releve.egressCacheGo),
        precedent: null,
        action: egressAction,
      },
      s,
    ),
    evaluer(
      {
        cle: 'supabase-base',
        service: 'Supabase',
        ressource: 'Taille de la base',
        valeur: releve.baseMo,
        unite: 'Mo',
        quota: q.supabaseBaseMo,
        precedent: null,
        action:
          'Chercher les tables qui grossissent (docs/procedures/admin-console-sql.md) ; aucune suppression sans accord écrit.',
      },
      s,
    ),
    evaluer(
      {
        cle: 'supabase-storage',
        service: 'Supabase',
        ressource: 'Storage',
        valeur: releve.storageMo,
        unite: 'Mo',
        quota: q.supabaseStorageMo,
        precedent: null,
        action:
          'Lister les plus gros objets du seau catalogue ; recompresser en WebP avant tout nouveau dépôt.',
      },
      s,
    ),
    evaluer(
      {
        cle: 'supabase-mau',
        service: 'Supabase',
        ressource: 'Utilisateurs actifs Auth (MAU)',
        valeur: releve.mau,
        unite: 'MAU',
        quota: q.supabaseMau,
        precedent: null,
        action: 'Seuls les admins ont un compte : une hausse est anormale, vérifier Auth.',
      },
      s,
    ),
  ].map((i) => ({
    ...i,
    ...(i.cle.startsWith('supabase-') && i.cle !== 'supabase-releve'
      ? { detail: `relevé du ${releve.date}` }
      : {}),
  }))
}

// --- Rapport -------------------------------------------------------------------------------------

const fmt = (n: number | null, d = 1): string =>
  n === null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: d })

export function rapportMarkdown(
  type: Rapport,
  maintenant: Date,
  indicateurs: Indicateur[],
  jours: JourWorkers[] | null,
  config: Config,
): string {
  const lignes = [
    `# FinOps HUTE : contrôle ${type} du ${maintenant.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '',
    '| Service | Ressource | Valeur | Quota | Utilisé | Fin de période (projeté) | Précédent | Niveau |',
    '|---|---|---|---|---|---|---|---|',
    ...indicateurs.map(
      (i) =>
        `| ${i.service} | ${i.ressource}${i.detail ? ` (${i.detail})` : ''} | ${fmt(i.valeur)} ${i.unite} | ${fmt(i.quota)} | ${i.pourcent === null ? '—' : `${fmt(i.pourcent)} %`} | ${i.pourcentProjete === null ? '—' : `${fmt(i.pourcentProjete)} %`} | ${fmt(i.precedent)} | ${i.niveau}${i.base === 'prévisionnel' ? ' (prévisionnel)' : ''} |`,
    ),
  ]
  if (jours && type !== 'horaire') {
    const scripts = [...new Set(jours.flatMap((j) => Object.keys(j.parScript)))].sort()
    const semaine = (de: number): number =>
      jours.slice(de, de + 7).reduce((s, j) => s + totalRequetes(j), 0)
    const cette = semaine(1)
    const avant = semaine(8)
    lignes.push(
      '',
      '## Requêtes Workers par jour (UTC)',
      '',
      `| Jour | ${scripts.map((s) => `${config.workers[s] ?? 'autre'} (${s})`).join(' | ')} | Total | Erreurs |`,
      `|---|${scripts.map(() => '---|').join('')}---|---|`,
      ...jours.slice(0, 8).map(
        (j) =>
          `| ${j.jour}${j === jours[0] ? ' (en cours)' : ''} | ${scripts.map((s) => fmt(j.parScript[s]?.requetes ?? 0, 0)).join(' | ')} | ${fmt(totalRequetes(j), 0)} | ${fmt(
            Object.values(j.parScript).reduce((s, x) => s + x.erreurs, 0),
            0,
          )} |`,
      ),
      '',
      `7 derniers jours complets : ${fmt(cette, 0)} requêtes ; 7 jours précédents : ${fmt(avant, 0)}${avant > 0 ? ` (${cette >= avant ? '+' : ''}${fmt((100 * (cette - avant)) / avant)} %)` : ''}. Pic : ${fmt(Math.max(...jours.slice(1).map(totalRequetes)), 0)} requêtes en un jour.`,
    )
  }
  const alertes = indicateurs.filter((i) => i.niveau !== 'normal')
  lignes.push('', '## Alertes et actions', '')
  lignes.push(
    ...(alertes.length
      ? alertes.map((i) => `- **${i.niveau}**, ${i.service}, ${i.ressource} : ${i.action}`)
      : ['Aucune alerte.']),
  )
  lignes.push(
    '',
    'Supabase : relevé manuel, l’offre Free n’a pas d’API de métriques. Valeurs projetées au rythme observé depuis le début de la période.',
  )
  return lignes.join('\n')
}

// --- Issues GitHub : une issue ouverte par alerte, mise à jour seulement quand le niveau change ---

export type IssueOuverte = { numero: number; cle: string; niveau: Niveau }
export type ActionIssue =
  | { type: 'ouvrir'; indicateur: Indicateur }
  | { type: 'changer'; numero: number; indicateur: Indicateur; avant: Niveau }
  | { type: 'fermer'; numero: number; indicateur: Indicateur }

const MARQUE = /<!-- finops:([a-z0-9-]+):(normal|attention|critique|urgent) -->/

export function lireMarque(
  corps: string | null | undefined,
): { cle: string; niveau: Niveau } | null {
  const m = MARQUE.exec(corps ?? '')
  return m ? { cle: m[1] ?? '', niveau: m[2] as Niveau } : null
}

/** Seuls les indicateurs évalués à ce passage peuvent ouvrir, changer ou fermer une issue. */
export function planIssues(ouvertes: IssueOuverte[], indicateurs: Indicateur[]): ActionIssue[] {
  const actions: ActionIssue[] = []
  for (const i of indicateurs) {
    const issue = ouvertes.find((o) => o.cle === i.cle)
    if (!issue && i.niveau !== 'normal') actions.push({ type: 'ouvrir', indicateur: i })
    else if (issue && i.niveau === 'normal')
      actions.push({ type: 'fermer', numero: issue.numero, indicateur: i })
    else if (issue && issue.niveau !== i.niveau)
      actions.push({ type: 'changer', numero: issue.numero, indicateur: i, avant: issue.niveau })
  }
  return actions
}

export function corpsAlerte(i: Indicateur): string {
  const evolution =
    i.valeur !== null && i.precedent
      ? `${i.valeur >= i.precedent ? '+' : ''}${fmt((100 * (i.valeur - i.precedent)) / i.precedent)} % sur la période précédente`
      : 'non calculable'
  return [
    `<!-- finops:${i.cle}:${i.niveau} -->`,
    '**ALERTE FINOPS — HUTE**',
    '',
    `Service : ${i.service}`,
    `Ressource : ${i.ressource}${i.detail ? ` (${i.detail})` : ''}`,
    `Niveau : ${i.niveau}${i.base === 'prévisionnel' ? ' (prévisionnel : rythme actuel prolongé jusqu’à la fin de la période)' : ''}`,
    `Utilisation : ${i.pourcent === null ? '—' : `${fmt(i.pourcent)} %`}${i.pourcentProjete === null ? '' : ` ; ${fmt(i.pourcentProjete)} % projetés en fin de période`}`,
    `Consommation : ${fmt(i.valeur)} ${i.unite}`,
    `Quota : ${i.quota === null ? 'sans quota (suivi en valeur absolue)' : `${fmt(i.quota)} ${i.unite}`}`,
    `Évolution : ${evolution}`,
    '',
    `Action recommandée : ${i.action}`,
    '',
    'Procédure : docs/finops/runbook.md. Politique : docs/finops/alerting-policy.md.',
  ].join('\n')
}

const titre = (i: Indicateur): string => `[FinOps] ${i.niveau} : ${i.service}, ${i.ressource}`

type Github = (chemin: string, init?: { method: string; body: unknown }) => Promise<unknown>

export async function synchroniserIssues(
  github: Github,
  indicateurs: Indicateur[],
): Promise<ActionIssue[]> {
  const liste = (await github('/issues?labels=finops&state=open&per_page=100')) as {
    number: number
    body: string | null
    pull_request?: unknown
  }[]
  const ouvertes = liste.flatMap((x) => {
    const m = x.pull_request ? null : lireMarque(x.body)
    return m ? [{ numero: x.number, ...m }] : []
  })
  const actions = planIssues(ouvertes, indicateurs)
  for (const a of actions) {
    const corps = corpsAlerte(a.indicateur)
    if (a.type === 'ouvrir') {
      // Le libellé peut déjà exister (422) : sans conséquence.
      await github('/labels', { method: 'POST', body: { name: 'finops', color: 'd93f0b' } }).catch(
        () => null,
      )
      await github('/issues', {
        method: 'POST',
        body: { title: titre(a.indicateur), body: corps, labels: ['finops'] },
      })
    } else if (a.type === 'changer') {
      await github(`/issues/${a.numero}`, {
        method: 'PATCH',
        body: { title: titre(a.indicateur), body: corps },
      })
      await github(`/issues/${a.numero}/comments`, {
        method: 'POST',
        body: {
          body: `Niveau : ${a.avant} → **${a.indicateur.niveau}**.\n\n${corps.split('\n').slice(1).join('\n')}`,
        },
      })
    } else {
      await github(`/issues/${a.numero}/comments`, {
        method: 'POST',
        body: {
          body: `Retour sous le seuil : ${a.indicateur.pourcent === null ? 'condition levée' : `${fmt(a.indicateur.pourcent)} %`}. Issue fermée automatiquement.`,
        },
      })
      await github(`/issues/${a.numero}`, {
        method: 'PATCH',
        body: {
          state: 'closed',
          body: corps.replace(MARQUE, `<!-- finops:${a.indicateur.cle}:normal -->`),
        },
      })
    }
  }
  return actions
}

// --- Appels réseau ---------------------------------------------------------------------------------

/** fetch avec 3 essais sur panne réseau, 429 ou 5xx ; le message d'erreur ne contient jamais de jeton. */
async function appeler(url: string, init: RequestInit, nom: string): Promise<unknown> {
  let derniere = ''
  for (let essai = 1; essai <= 3; essai++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) })
      if (r.ok) return r.status === 204 ? null : await r.json()
      derniere = `HTTP ${r.status}`
      if (r.status !== 429 && r.status < 500) break
    } catch (e) {
      derniere = e instanceof Error ? e.name : 'erreur réseau'
    }
    await new Promise((ok) => setTimeout(ok, 2000 * essai))
  }
  throw new Error(`${nom} injoignable (${derniere})`)
}

function panne(cle: string, ressource: string, message: string, action: string): Indicateur {
  return {
    cle,
    service: 'FinOps',
    ressource,
    valeur: null,
    unite: '',
    quota: null,
    pourcent: null,
    pourcentProjete: null,
    precedent: null,
    niveau: 'critique',
    base: 'absolu',
    action: `${message}. ${action}`,
  }
}

const ok = (cle: string, ressource: string): Indicateur => ({
  ...panne(cle, ressource, '', ''),
  niveau: 'normal',
  action: '',
})

async function principal(argv: string[], env: NodeJS.ProcessEnv): Promise<number> {
  const config = JSON.parse(
    readFileSync(new URL('./config.json', import.meta.url), 'utf8'),
  ) as Config
  const maintenant = new Date()
  const mode = (
    ['intensif', 'normal'].includes(env.FINOPS_MODE ?? '') ? env.FINOPS_MODE : 'auto'
  ) as Mode

  if (argv.includes('--garde-test-de-charge')) {
    const intensif = mode === 'intensif' || (mode === 'auto' && enPic(maintenant, config.pics))
    if (!intensif) return 0
    console.error(
      '::error title=Test de charge refusé::Période de pic (scripts/finops/config.json) : le quota de 100 000 requêtes Workers par jour est commun à la production et à la préproduction (DEF-37).',
    )
    return 1
  }

  const force = argv[argv.indexOf('--rapport') + 1]
  const type: Rapport | null =
    argv.includes('--rapport') && (force === 'hebdo' || force === 'quotidien')
      ? force
      : planifier(maintenant, mode, config)
  if (!type) {
    console.log(`Rien à contrôler à ce passage (mode ${mode}, hors pic ou hors heure du rapport).`)
    return 0
  }

  const indicateurs: Indicateur[] = []
  let jours: JourWorkers[] | null = null
  const jeton = env.CLOUDFLARE_ANALYTICS_TOKEN
  const compte = env.CLOUDFLARE_ACCOUNT_ID
  if (!jeton || !compte) {
    indicateurs.push(
      panne(
        'collecte-cloudflare',
        'Collecte des métriques Workers',
        'CLOUDFLARE_ANALYTICS_TOKEN ou CLOUDFLARE_ACCOUNT_ID absent de l’environnement GitHub « finops »',
        'Voir docs/finops/runbook.md §1.',
      ),
    )
  } else {
    try {
      const reponse = await appeler(
        'https://api.cloudflare.com/client/v4/graphql',
        {
          method: 'POST',
          headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json' },
          body: JSON.stringify({ query: requeteGraphql(maintenant), variables: { compte } }),
        },
        'API GraphQL Cloudflare',
      )
      jours = lireGraphql(reponse, maintenant)
      indicateurs.push(
        ok('collecte-cloudflare', 'Collecte des métriques Workers'),
        ...indicateursWorkers(jours, maintenant, config),
      )
    } catch (e) {
      indicateurs.push(
        panne(
          'collecte-cloudflare',
          'Collecte des métriques Workers',
          e instanceof Error ? e.message : 'échec',
          'Vérifier le jeton (droit Account Analytics: Read) et status.cloudflare.com ; le contrôle reprend au passage suivant.',
        ),
      )
    }
  }
  if (type !== 'horaire') {
    try {
      indicateurs.push(
        ...indicateursSupabase(lireReleve(env.FINOPS_SUPABASE_RELEVE), maintenant, config),
      )
    } catch (e) {
      indicateurs.push(
        panne(
          'supabase-releve',
          'Relevé de la page Usage (production)',
          e instanceof Error ? e.message : 'relevé illisible',
          'Corriger la variable FINOPS_SUPABASE_RELEVE (docs/finops/runbook.md §2).',
        ),
      )
    }
  }

  const rapport = rapportMarkdown(
    type,
    maintenant,
    indicateurs.filter((i) => !i.cle.startsWith('collecte-') || i.niveau !== 'normal'),
    jours,
    config,
  )
  writeFileSync('finops-rapport.md', `${rapport}\n`)
  writeFileSync(
    'finops-mesures.json',
    `${JSON.stringify({ date: maintenant.toISOString(), type, indicateurs, jours }, null, 2)}\n`,
  )
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${rapport}\n`)
  console.log(rapport)

  if (env.GITHUB_TOKEN && env.GITHUB_REPOSITORY) {
    const base = `https://api.github.com/repos/${env.GITHUB_REPOSITORY}`
    const github: Github = (chemin, init) =>
      appeler(
        `${base}${chemin}`,
        {
          method: init?.method ?? 'GET',
          headers: {
            authorization: `Bearer ${env.GITHUB_TOKEN}`,
            accept: 'application/vnd.github+json',
            'content-type': 'application/json',
          },
          ...(init ? { body: JSON.stringify(init.body) } : {}),
        },
        'API GitHub',
      )
    const actions = await synchroniserIssues(github, indicateurs)
    console.log(
      `Issues : ${actions.length ? actions.map((a) => `${a.type} ${a.indicateur.cle}`).join(', ') : 'aucun changement'}.`,
    )
  } else {
    console.log('GITHUB_TOKEN absent : alertes affichées seulement (exécution locale).')
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal(process.argv.slice(2), process.env).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(
        `::error title=Contrôle FinOps en échec::${e instanceof Error ? e.message : 'erreur inconnue'}`,
      )
      process.exit(1)
    },
  )
}
