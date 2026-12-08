// Contrôle des budgets de taille (architecture §4.6, CA-NF-02). Le build échoue en cas de dépassement.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const ASSETS = join('dist', 'assets')
const HTML = join('dist', 'index.html')

/** Fichiers JS chargés par index.html : `<script src>` et `<link rel="modulepreload">`. */
function initialScripts(): Set<string> {
  if (!existsSync(HTML)) return new Set()
  const html = readFileSync(HTML, 'utf8')
  const names = [...html.matchAll(/\/assets\/([\w.-]+\.js)/g)].map((m) => m[1] ?? '')
  return new Set(names.filter(Boolean))
}
const INITIAL_FILES = initialScripts()
const INITIAL = { test: (name: string) => INITIAL_FILES.has(name) }
const FONTS = join('dist', 'fonts')
const KB = 1024

type Budget = {
  label: string
  dir: string
  match: { test: (name: string) => boolean }
  maxKb: number
  /** Les fichiers déjà compressés (WOFF2) sont mesurés tels quels. */
  measure: 'gzip' | 'raw'
}

const BUDGETS: Budget[] = [
  // Chargement initial : le script d'entrée ET les chunks qu'il précharge (modulepreload). Le
  // découpage du bundler peut sortir du code partagé de l'entrée : il reste chargé d'emblée.
  { label: 'chargement initial (JS)', dir: ASSETS, match: INITIAL, maxKb: 110, measure: 'gzip' },
  { label: 'styles (CSS)', dir: ASSETS, match: /^index-.*\.css$/, maxKb: 30, measure: 'gzip' },
  // Parcours de composition : étapes chargées à la demande, avec dnd-kit (architecture §4.6).
  {
    label: 'compose (JS)',
    dir: ASSETS,
    match: /^(TracksStep|GuestsStep|RecapStep)-.*\.js$/,
    maxKb: 60,
    measure: 'gzip',
  },
  // Partage (architecture §4.6) : html-to-image, chargé seulement pour créer l'image.
  { label: 'carte PNG (JS)', dir: ASSETS, match: /^renderPng-.*\.js$/, maxKb: 15, measure: 'gzip' },
  // Confirmation : feuille, souche, barre de partage et carte hors écran.
  {
    label: 'confirmation (JS)',
    dir: ASSETS,
    match: /^ConfirmationPage-.*\.js$/,
    maxKb: 15,
    measure: 'gzip',
  },
  // Résultats (architecture §4.6) : onglets, barres, sondage de 60 s.
  {
    label: 'résultats (JS)',
    dir: ASSETS,
    match: /^ResultsPage-.*\.js$/,
    maxKb: 15,
    measure: 'gzip',
  },
  // Résultats par défi et liste des défis (ADR-010), chargés à la demande.
  {
    label: 'défis (JS)',
    dir: ASSETS,
    match: /^ChallengeResultsPage-.*\.js$/,
    maxKb: 15,
    measure: 'gzip',
  },
  // Page de vote (ADR-014), chargée à la demande.
  {
    label: 'vote (JS)',
    dir: ASSETS,
    match: /^VotePage-.*\.js$/,
    maxKb: 10,
    measure: 'gzip',
  },
  // Administration (architecture §4.6) : supabase-js et les écrans admin, hors budget public.
  {
    label: 'administration (JS)',
    dir: ASSETS,
    match: /^AdminApp-.*\.js$/,
    maxKb: 150,
    measure: 'gzip',
  },
  { label: 'polices (WOFF2)', dir: FONTS, match: /\.woff2$/, maxKb: 120, measure: 'raw' },
  // Aperçu des liens partagés (og:image de /t/:code, architecture §9) : 300 Ko au plus.
  {
    label: 'image Open Graph (PNG)',
    dir: 'dist',
    match: /^og-default\.png$/,
    maxKb: 300,
    measure: 'raw',
  },
]

const sizeOf = (path: string, measure: Budget['measure']) =>
  measure === 'gzip' ? gzipSync(readFileSync(path)).length : statSync(path).size

let failed = false
for (const { label, dir, match, maxKb, measure } of BUDGETS) {
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => match.test(n)) : []
  if (names.length === 0) {
    failed = true
    console.log(`KO  ${label} : aucun fichier trouvé dans ${dir}`)
    continue
  }
  const total = names.reduce((sum, n) => sum + sizeOf(join(dir, n), measure), 0)
  const ok = total <= maxKb * KB
  if (!ok) failed = true
  console.log(`${ok ? 'OK ' : 'KO '} ${label} : ${(total / KB).toFixed(1)} Ko / ${maxKb} Ko`)
}

// L'image Open Graph doit faire 1200 × 630 : c'est ce que le Worker annonce (og:image:width/height).
const OG_IMAGE = join('dist', 'og-default.png')
if (existsSync(OG_IMAGE)) {
  const png = readFileSync(OG_IMAGE)
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)]
  const ok = png.subarray(1, 4).toString('ascii') === 'PNG' && width === 1200 && height === 630
  if (!ok) failed = true
  console.log(`${ok ? 'OK ' : 'KO '} image Open Graph : ${width} × ${height} (1200 × 630 attendu)`)
}

// Images du catalogue (audit T-26) : servies par Cloudflare depuis public/images/, 100 Ko au plus
// chacune et seulement en WebP, PNG ou JPEG (le motif de shared/image-url.ts). Dossier facultatif.
const IMAGES = join('dist', 'images')
if (existsSync(IMAGES)) {
  const files = readdirSync(IMAGES, { recursive: true, withFileTypes: true }).filter(
    (e) => e.isFile() && !e.name.startsWith('.'),
  )
  let imagesOk = true
  for (const file of files) {
    const path = join(file.parentPath, file.name)
    const ok = /\.(webp|png|jpe?g)$/.test(file.name) && statSync(path).size <= 100 * KB
    if (!ok) {
      failed = true
      imagesOk = false
      console.log(`KO  image du catalogue : ${path} (WebP, PNG ou JPEG de 100 Ko au plus)`)
    }
  }
  if (imagesOk) console.log(`OK  images du catalogue : ${files.length} fichier(s) vérifié(s)`)
}

if (failed) {
  console.error('Budget de taille dépassé.')
  process.exit(1)
}
