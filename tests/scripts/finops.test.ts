// Surveillance des quotas (DEF-37) : seuils, calendrier, projections, relevé, déduplication des
// issues. Données simulées uniquement : aucun appel réseau.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  type Config,
  evaluer,
  indicateursSupabase,
  indicateursWorkers,
  lireGraphql,
  lireMarque,
  lireReleve,
  niveauDe,
  planIssues,
  planifier,
  projeter,
  rapportMarkdown,
  requeteGraphql,
  synchroniserIssues,
  corpsAlerte,
} from '../../scripts/finops/finops.ts'

const config = JSON.parse(readFileSync('scripts/finops/config.json', 'utf8')) as Config
const s = config.seuils
const ligne = (script: string, requests: number, cpuUs = 2000) => ({
  sum: { requests, subrequests: requests, errors: 0 },
  quantiles: { cpuTimeP99: cpuUs },
  dimensions: { scriptName: script },
})
const reponse = (jours: ReturnType<typeof ligne>[][]) => ({
  data: { viewer: { accounts: [Object.fromEntries(jours.map((j, i) => [`j${i}`, j]))] } },
})

describe('seuils', () => {
  it('70, 85 et 95 % ouvrent attention, critique et urgent', () => {
    expect(niveauDe(69.9, s)).toBe('normal')
    expect(niveauDe(70, s)).toBe('attention')
    expect(niveauDe(84.9, s)).toBe('attention')
    expect(niveauDe(85, s)).toBe('critique')
    expect(niveauDe(95, s)).toBe('urgent')
    expect(niveauDe(130, s)).toBe('urgent')
  })

  it('la vitesse compte : 60 % observés mais 96 % projetés = urgent prévisionnel', () => {
    const i = evaluer(
      {
        cle: 'x',
        service: 'Cloudflare',
        ressource: 'r',
        valeur: 60,
        unite: '',
        quota: 100,
        projete: 96,
        precedent: null,
        action: '',
      },
      s,
    )
    expect(i).toMatchObject({
      pourcent: 60,
      pourcentProjete: 96,
      niveau: 'urgent',
      base: 'prévisionnel',
    })
  })

  it('sans quota : suivi en valeur absolue, jamais de pourcentage inventé', () => {
    const i = evaluer(
      {
        cle: 'x',
        service: 'Cloudflare',
        ressource: 'r',
        valeur: 5,
        unite: '',
        quota: null,
        precedent: null,
        action: '',
      },
      s,
    )
    expect(i).toMatchObject({ pourcent: null, niveau: 'normal', base: 'absolu' })
  })
})

describe('calendrier', () => {
  const pic = new Date('2026-12-20T10:00:00Z')
  const lundiHorsPic = new Date('2027-01-04T07:10:00Z')
  it('en pic : contrôle horaire, rapport quotidien à l’heure du rapport', () => {
    expect(planifier(pic, 'auto', config)).toBe('horaire')
    expect(planifier(new Date('2026-12-20T07:05:00Z'), 'auto', config)).toBe('quotidien')
  })
  it('hors pic : seul le lundi à l’heure du rapport travaille', () => {
    expect(planifier(lundiHorsPic, 'auto', config)).toBe('hebdo')
    expect(planifier(new Date('2027-01-05T07:10:00Z'), 'auto', config)).toBeNull()
    expect(planifier(new Date('2027-01-04T08:10:00Z'), 'auto', config)).toBeNull()
  })
  it('FINOPS_MODE force ou coupe le mode intensif', () => {
    expect(planifier(new Date('2027-01-05T10:00:00Z'), 'intensif', config)).toBe('horaire')
    expect(planifier(pic, 'normal', config)).toBeNull()
  })
})

describe('projection', () => {
  const debut = new Date('2026-12-20T00:00:00Z')
  const fin = new Date('2026-12-21T00:00:00Z')
  it('prolonge le rythme jusqu’à la fin de la période', () => {
    expect(projeter(30_000, debut, fin, new Date('2026-12-20T06:00:00Z'), 3)).toBe(120_000)
  })
  it('null trop tôt dans la période (bruit du petit matin)', () => {
    expect(projeter(5_000, debut, fin, new Date('2026-12-20T01:00:00Z'), 3)).toBeNull()
  })
})

describe('Cloudflare', () => {
  const maintenant = new Date('2026-12-26T12:00:00Z')
  it('requête : 15 fenêtres UTC, aujourd’hui arrêté à maintenant', () => {
    const q = requeteGraphql(maintenant)
    expect(q.match(/workersInvocationsAdaptive/g)).toHaveLength(15)
    expect(q).toContain(
      'j0: workersInvocationsAdaptive(limit: 100, filter: { datetime_geq: "2026-12-26T00:00:00.000Z", datetime_leq: "2026-12-26T12:00:00.000Z" })',
    )
    expect(q).toContain(
      'datetime_geq: "2026-12-25T00:00:00.000Z", datetime_leq: "2026-12-25T23:59:59.000Z"',
    )
  })

  it('compte entier, environnements distingués, alerte prévisionnelle à mi-journée', () => {
    const jours = lireGraphql(
      reponse([
        [ligne('tracklist', 40_000), ligne('hute-staging', 5_000, 9_000)],
        [ligne('tracklist', 20_000)],
      ]),
      maintenant,
    )
    const [req, cpu] = indicateursWorkers(jours, maintenant, config)
    expect(req).toMatchObject({
      valeur: 45_000,
      pourcent: 45,
      pourcentProjete: 90,
      niveau: 'critique',
      base: 'prévisionnel',
      precedent: 20_000,
    })
    expect(req?.detail).toBe('production (tracklist) : 40000 ; préproduction (hute-staging) : 5000')
    expect(cpu).toMatchObject({ valeur: 9, niveau: 'critique' })
    expect(cpu?.ressource).toContain('hute-staging')
  })

  it('erreur GraphQL ou compte absent : exception explicite', () => {
    expect(() => lireGraphql({ errors: [{ message: 'not authorized' }] }, maintenant)).toThrow(
      /not authorized/,
    )
    expect(() => lireGraphql({ data: { viewer: { accounts: [] } } }, maintenant)).toThrow(
      /compte introuvable/,
    )
  })

  it('rapport quotidien : tableau par jour et comparaison de semaine', () => {
    const jours = lireGraphql(
      reponse(Array.from({ length: 15 }, (_, i) => [ligne('tracklist', i < 8 ? 2_000 : 1_000)])),
      maintenant,
    )
    const md = rapportMarkdown(
      'quotidien',
      maintenant,
      indicateursWorkers(jours, maintenant, config),
      jours,
      config,
    )
    expect(md).toContain('production (tracklist)')
    expect(md).toContain('(+100 %)')
    expect(md).toContain('Aucune alerte.')
  })
})

describe('relevé Supabase', () => {
  const texte = JSON.stringify({
    date: '2026-12-17',
    debutPeriode: '2026-12-01',
    finPeriode: '2027-01-01',
    egressGo: 2.5,
    egressCacheGo: 0.2,
    baseMo: 30,
    storageMo: 12,
    mau: 2,
  })
  it('valide le format et refuse un relevé incohérent', () => {
    expect(lireReleve(texte)?.egressGo).toBe(2.5)
    expect(lireReleve('')).toBeNull()
    expect(() => lireReleve(JSON.stringify({ ...JSON.parse(texte), egressGo: -1 }))).toThrow(
      /egressGo/,
    )
    expect(() => lireReleve(JSON.stringify({ ...JSON.parse(texte), date: '17/12' }))).toThrow(
      /date/,
    )
  })
  it('egress à 50 % après 17 jours sur 31 : 91 % projetés, critique prévisionnel', () => {
    const egress = indicateursSupabase(
      lireReleve(texte),
      new Date('2026-12-18T07:00:00Z'),
      config,
    ).find((i) => i.cle === 'supabase-egress')
    expect(egress).toMatchObject({ pourcent: 50, niveau: 'critique', base: 'prévisionnel' })
  })
  it('relevé absent ou périmé : alerte attention', () => {
    expect(indicateursSupabase(null, new Date(), config)[0]).toMatchObject({
      cle: 'supabase-releve',
      niveau: 'attention',
    })
    const vieux = indicateursSupabase(lireReleve(texte), new Date('2026-12-30T07:00:00Z'), config)
    expect(vieux.find((i) => i.cle === 'supabase-releve')).toMatchObject({ valeur: 13 })
  })
})

describe('déduplication des issues', () => {
  const ind = (cle: string, niveau: 'normal' | 'attention' | 'critique') => ({
    ...evaluer(
      {
        cle,
        service: 'Cloudflare',
        ressource: 'r',
        valeur: 1,
        unite: '',
        quota: null,
        precedent: null,
        action: 'a',
      },
      s,
    ),
    niveau,
  })

  it('ouvre, change, ferme ; rien si le niveau est inchangé', () => {
    const ouvertes = [
      { numero: 1, cle: 'a', niveau: 'attention' as const },
      { numero: 2, cle: 'b', niveau: 'attention' as const },
      { numero: 3, cle: 'c', niveau: 'critique' as const },
    ]
    const actions = planIssues(ouvertes, [
      ind('a', 'attention'),
      ind('b', 'critique'),
      ind('c', 'normal'),
      ind('d', 'attention'),
      ind('e', 'normal'),
    ])
    expect(actions.map((x) => `${x.type}:${x.indicateur.cle}`)).toEqual([
      'changer:b',
      'fermer:c',
      'ouvrir:d',
    ])
  })

  it('un indicateur non évalué à ce passage ne ferme pas son issue', () => {
    expect(
      planIssues(
        [{ numero: 9, cle: 'supabase-egress', niveau: 'attention' }],
        [ind('a', 'normal')],
      ),
    ).toEqual([])
  })

  it('marque lue dans le corps ; le corps reprend le modèle d’alerte, sans jeton', () => {
    const corps = corpsAlerte({
      ...ind('cloudflare-requetes-jour', 'attention'),
      pourcent: 73,
      quota: 100_000,
      valeur: 73_000,
      precedent: 65_000,
    })
    expect(lireMarque(corps)).toEqual({ cle: 'cloudflare-requetes-jour', niveau: 'attention' })
    expect(corps).toContain('**ALERTE FINOPS — HUTE**')
    expect(corps).toContain('Évolution : +12,3 %')
  })

  it('synchronisation : appels GitHub attendus, pull requests ignorées', async () => {
    const github = vi.fn<
      (chemin: string, init?: { method: string; body: unknown }) => Promise<unknown>
    >(async (chemin) =>
      chemin.startsWith('/issues?')
        ? [
            { number: 4, body: '<!-- finops:a:critique -->' },
            { number: 5, body: '<!-- finops:b:attention -->', pull_request: {} },
          ]
        : {},
    )
    await synchroniserIssues(github, [ind('a', 'normal'), ind('b', 'attention')])
    const appels = github.mock.calls.map(([chemin, init]) => `${init?.method ?? 'GET'} ${chemin}`)
    expect(appels).toEqual([
      'GET /issues?labels=finops&state=open&per_page=100',
      'POST /issues/4/comments',
      'PATCH /issues/4',
      'POST /labels',
      'POST /issues',
    ])
  })
})
