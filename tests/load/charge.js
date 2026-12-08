// Test de charge CA-NF-03 (cadrage OT-3, plan tâche 3.8) : 20 soumissions par seconde et
// 300 lectures par seconde pendant 10 minutes, en préproduction uniquement, 0 % d'erreur serveur.
//
// Lancé par .github/workflows/load-test.yml (Actions → « Test de charge » → Run workflow).
//
// - Soumissions : submit_playlist appelée directement sur l'API Supabase avec la clé secrète, comme
//   le fait le Worker. Turnstile bloque toute soumission automatisée par /api/submit (c'est voulu) :
//   la vérification Turnstile du Worker n'est donc pas mesurée, la base l'est.
// - Lectures : réparties comme le trafic réel (architecture §3.4) : /api/catalog et /api/stats sur
//   le Worker, comme le front (copie en mémoire du Worker, worker/routes/public-read.ts), et une
//   part de /t/:code. `lectures_base` compte celles que le Worker a dû relire en base.
//
// - Votes (sprint 5 des défis de vote, VOTE_RATE > 0) : submit_challenge_response sur l'API
//   Supabase avec la clé secrète, sur le premier vote actif (duel ou chanson d'entrée). Avec
//   READ_TARGET=votes, les lectures vont à /api/challenges et aux options et résultats de ce vote.
//
// Quota : chaque lecture compte dans les 100 000 requêtes/jour du Worker (offre gratuite, partagées
// avec la production). 300 lectures/s pendant 1 min = 18 000 ; ne pas lancer 10 min à ce rythme.
//
// Les participations créées ont un pseudo « Charge… » : la requête de nettoyage est dans
// docs/procedures/test-de-charge.md.
/* global __ENV, __VU, __ITER -- variables globales de k6 */
import http from 'k6/http'
import { check, fail } from 'k6'
import { Counter } from 'k6/metrics'

const SUPABASE_URL = __ENV.SUPABASE_URL
const PUBLISHABLE_KEY = __ENV.SUPABASE_PUBLISHABLE_KEY
const SECRET_KEY = __ENV.SUPABASE_SECRET_KEY
const SITE_URL = (__ENV.SITE_URL || '').replace(/\/$/, '')
const DURATION = __ENV.DURATION || '10m'
const SUBMIT_RATE = Number(__ENV.SUBMIT_RATE || 20)
const READ_RATE = Number(__ENV.READ_RATE || 300)
const VOTE_RATE = Number(__ENV.VOTE_RATE || 0)
// Diagnostic : « mix » (trafic réel), « votes » (pages de vote) ou une seule lecture.
const READ_TARGET = __ENV.READ_TARGET || 'mix'
const VOTE_READS = ['/api/challenges', '/api/challenges/:id/options', '/api/challenges/:id/stats']
const REQUESTS = [
  'submit_playlist',
  'submit_challenge_response',
  '/api/catalog',
  '/api/stats',
  '/t/:code',
  ...VOTE_READS,
]

const serverErrors = new Counter('erreurs_serveur')
const refused = new Counter('soumissions_refusees')
const dbReads = new Counter('lectures_base')

export const options = {
  discardResponseBodies: false,
  // Un scénario à 0 par seconde est retiré : on peut mesurer les soumissions ou les lectures seules.
  scenarios: Object.fromEntries(
    Object.entries({
      soumissions: {
        executor: 'constant-arrival-rate',
        exec: 'submit',
        rate: SUBMIT_RATE,
        timeUnit: '1s',
        duration: DURATION,
        preAllocatedVUs: 40,
        maxVUs: 200,
      },
      votes: {
        executor: 'constant-arrival-rate',
        exec: 'vote',
        rate: VOTE_RATE,
        timeUnit: '1s',
        duration: DURATION,
        preAllocatedVUs: 40,
        maxVUs: 200,
      },
      lectures: {
        executor: 'constant-arrival-rate',
        exec: 'read',
        rate: READ_RATE,
        timeUnit: '1s',
        duration: DURATION,
        preAllocatedVUs: 150,
        maxVUs: 600,
      },
    }).filter(([, scenario]) => scenario.rate > 0),
  ),
  thresholds: {
    // CA-NF-03 : 0 % d'erreur serveur. Une soumission refusée par la base (pseudo, campagne) compte
    // à part : le test la rend visible mais ne la confond pas avec une panne.
    erreurs_serveur: ['count==0'],
    soumissions_refusees: ['count==0'],
    'http_req_failed{scenario:soumissions}': ['rate==0'],
    'http_req_failed{scenario:lectures}': ['rate==0'],
    // Repères de latence, révisables après le premier test.
    'http_req_duration{scenario:soumissions}': ['p(95)<1500'],
    'http_req_duration{scenario:lectures}': ['p(95)<800'],
    // Défis de vote (cahier, sprint 5) : vote p95 < 1 s, lectures des pages de vote p95 < 500 ms.
    'http_req_failed{scenario:votes}': ['rate==0'],
    'http_req_duration{scenario:votes}': ['p(95)<1000'],
    'http_req_duration{lecture:vote}': ['p(95)<500'],
    // Les cadences demandées ont été tenues (aucune itération abandonnée faute de VU).
    dropped_iterations: ['count==0'],
    // Mesure par type de requête (seuils toujours tenus, présents pour figurer dans le résumé) :
    // c'est ce qui désigne le goulot quand la latence globale dérape.
    ...Object.fromEntries(
      REQUESTS.flatMap((r) => [
        [`http_req_duration{requete:${r}}`, ['max>=0']],
        [`http_reqs{requete:${r}}`, ['count>=0']],
      ]),
    ),
    lectures_base: ['count>=0'],
  },
}

const json = { 'content-type': 'application/json' }
const publicHeaders = { ...json, apikey: PUBLISHABLE_KEY }

export function setup() {
  for (const [name, value] of Object.entries({
    SUPABASE_URL,
    PUBLISHABLE_KEY,
    SECRET_KEY,
    SITE_URL,
  })) {
    if (!value) fail(`Variable manquante : ${name}`)
  }
  const res = http.post(`${SUPABASE_URL}/rest/v1/rpc/get_catalog`, '{}', { headers: publicHeaders })
  if (res.status !== 200) fail(`get_catalog a répondu ${res.status}`)
  const catalog = res.json()
  if (!catalog.campaign.isOpen)
    fail('La campagne est fermée : ouvre-la avant le test (docs/procedures/campagne.md).')
  const trackIds = catalog.tracks.map((t) => t.id)
  const guestIds = catalog.guests.map((g) => g.id)
  if (trackIds.length === 0) fail('Catalogue vide : aucun titre actif.')
  // Premier vote actif : obligatoire si l'on vote ou si l'on lit les pages de vote.
  let vote = null
  if (VOTE_RATE > 0 || READ_TARGET === 'votes') {
    const list = http.post(`${SUPABASE_URL}/rest/v1/rpc/get_challenges`, '{}', {
      headers: publicHeaders,
    })
    const active = (list.json('active') || []).find((c) => c.kind !== 'setlist')
    if (!active) fail('Aucun vote en cours : publie un duel ou une chanson d’entrée de test.')
    const opts = http.post(
      `${SUPABASE_URL}/rest/v1/rpc/get_challenge_options`,
      JSON.stringify({ p_id: active.id }),
      { headers: publicHeaders },
    )
    const optionIds = (opts.json('options') || []).map((o) => o.id)
    if (optionIds.length < 2) fail(`Le vote ${active.id} n’a pas d’options publiées.`)
    vote = { id: active.id, optionIds }
  }
  return {
    vote,
    trackIds,
    guestIds,
    maxTracks: Math.min(catalog.campaign.maxTracks, trackIds.length),
    maxGuests: Math.min(catalog.campaign.maxGuests, guestIds.length),
    noticeVersion: catalog.campaign.noticeVersion,
  }
}

const pick = (ids, n) => {
  const copy = ids.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, n)
}

// Pseudo sans chiffre ni voyelle après « Charge » : 8 chiffres ou plus seraient pris pour un numéro
// de téléphone (RG-MOD-01), sans voyelle aucun terme interdit ne peut se former par hasard, et
// sans « w » ni « h » pas de « www » ni « http », pris pour un lien.
const CONSONANTS = 'bcdfgjklmnpqrstvxz'
const letters = (n) => {
  let out = ''
  do {
    out = CONSONANTS[n % CONSONANTS.length] + out
    n = Math.floor(n / CONSONANTS.length)
  } while (n > 0)
  return out
}

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })

export function submit(data) {
  const body = {
    p_nickname: `Charge${letters(__VU)}${letters(__ITER)}`,
    p_track_ids: pick(data.trackIds, 1 + Math.floor(Math.random() * data.maxTracks)),
    p_guest_ids: pick(data.guestIds, Math.floor(Math.random() * (data.maxGuests + 1))),
    p_notice_version: data.noticeVersion,
    p_idempotency_key: uuid(),
    p_compose_duration_s: 30 + Math.floor(Math.random() * 300),
  }
  const res = http.post(`${SUPABASE_URL}/rest/v1/rpc/submit_playlist`, JSON.stringify(body), {
    headers: { ...json, apikey: SECRET_KEY },
    tags: { requete: 'submit_playlist' },
  })
  if (res.status >= 500 || res.status === 0) serverErrors.add(1, { requete: 'submit_playlist' })
  else if (res.status !== 200) refused.add(1, { statut: String(res.status) })
  check(res, { 'soumission acceptée (200, code)': (r) => r.status === 200 && !!r.json('code') })
}

export function vote(data) {
  const body = {
    p_challenge_id: data.vote.id,
    p_option_id: data.vote.optionIds[Math.floor(Math.random() * data.vote.optionIds.length)],
    p_idempotency_key: uuid(),
  }
  const res = http.post(
    `${SUPABASE_URL}/rest/v1/rpc/submit_challenge_response`,
    JSON.stringify(body),
    { headers: { ...json, apikey: SECRET_KEY }, tags: { requete: 'submit_challenge_response' } },
  )
  if (res.status >= 500 || res.status === 0)
    serverErrors.add(1, { requete: 'submit_challenge_response' })
  else if (res.status !== 200) refused.add(1, { statut: String(res.status) })
  check(res, { 'vote accepté (200)': (r) => r.status === 200 && r.json('created') === true })
}

function readVote(data) {
  const requete = VOTE_READS[Math.floor(Math.random() * VOTE_READS.length)]
  const path = requete.replace(':id', String(data.vote.id))
  const res = http.get(`${SITE_URL}${path}`, {
    tags: { requete, lecture: 'vote', name: `${SITE_URL}${requete}` },
  })
  if (res.headers['X-Cache'] === 'miss') dbReads.add(1, { requete })
  if (res.status >= 500 || res.status === 0) serverErrors.add(1, { requete })
  check(res, { 'lecture réussie (200)': (r) => r.status === 200 })
}

export function read(data) {
  if (READ_TARGET === 'votes') return readVote(data)
  const roll =
    READ_TARGET === '/api/catalog'
      ? 0
      : READ_TARGET === '/api/stats'
        ? 0.5
        : READ_TARGET === '/t/:code'
          ? 0.95
          : Math.random()
  let res
  let requete
  if (roll < 0.9) {
    requete = roll < 0.45 ? '/api/catalog' : '/api/stats'
    res = http.get(`${SITE_URL}${requete}`, { tags: { requete } })
    if (res.headers['X-Cache'] === 'miss') dbReads.add(1, { requete })
  } else {
    // Lien partagé : code au hasard. Une page générique est servie pour un code inconnu (200).
    requete = '/t/:code'
    const code = Array.from(
      { length: 10 },
      () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Math.floor(Math.random() * 32)],
    ).join('')
    res = http.get(`${SITE_URL}/t/${code}`, { tags: { requete, name: `${SITE_URL}/t/:code` } })
  }
  if (res.status >= 500 || res.status === 0) serverErrors.add(1, { requete })
  check(res, { 'lecture réussie (200)': (r) => r.status === 200 })
}
