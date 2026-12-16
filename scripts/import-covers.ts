// Rapatrie dans le dépôt des pochettes hébergées ailleurs (par exemple dans le Storage de la
// préproduction) et prépare le SQL qui fait pointer le catalogue vers leurs chemins /images/….
// Les images sont servies par Cloudflare avec le site, pas par Supabase (T-26, docs/procedures/images.md).
//
// Entrée : un dossier contenant `pochettes.json` (tableau des adresses d'origine) et, pour l'adresse
// de rang i (à partir de 1), un fichier `pochette-<i sur 3 chiffres>.<ext>` déjà téléchargé.
// La procédure images.md (« Rapatrier des pochettes hébergées ailleurs ») produit ce dossier.
//
//   node scripts/import-covers.ts <dossier> [--folder titres]
//
// Sortie : un .webp de 100 Ko au plus par adresse (600 × 600, portrait de guest 400 × 400), dans public/images/<sous-dossier
// d'origine : projets, titres ou guests ; sinon --folder>/,
// et supabase/restauration/pochettes.sql (mise à jour par adresse : tracks, projects et guests).
// Seulement avec l'accord de l'ayant droit pour chaque visuel (cadrage D-3, RG-PAR-04).
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import sharp from 'sharp'

const MAX_BYTES = 100 * 1024
const SIZE = 600
const PORTRAIT_SIZE = 400

const args = process.argv.slice(2)
const folderIndex = args.indexOf('--folder')
const folder: string = folderIndex >= 0 ? (args[folderIndex + 1] ?? '') : 'titres'
const dir = args.find((a, i) => !a.startsWith('--') && (folderIndex < 0 || i !== folderIndex + 1))
if (!dir || !/^[a-z0-9-]+$/.test(folder)) {
  console.error('Usage : node scripts/import-covers.ts <dossier> [--folder titres]')
  process.exit(1)
}

const urls: unknown = JSON.parse(await readFile(join(dir, 'pochettes.json'), 'utf8'))
if (!Array.isArray(urls) || !urls.every((u) => typeof u === 'string' && u.startsWith('https://'))) {
  throw new Error('pochettes.json doit être un tableau d’adresses https://')
}
const files = await readdir(dir)

// Nom de fichier en minuscules, sans accent ni espace (règle de shared/image-url.ts).
function slug(url: string): string {
  const path = decodeURIComponent(new URL(url).pathname)
  const clean = basename(path, extname(path))
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return clean || 'pochette'
}

async function toWebp(input: Buffer, size: number): Promise<Buffer> {
  for (const quality of [82, 75, 68, 60, 52, 45]) {
    const out = await sharp(input)
      .rotate()
      .resize(size, size, { fit: 'cover' })
      .webp({ quality })
      .toBuffer()
    if (out.length <= MAX_BYTES) return out
  }
  throw new Error('impossible de descendre sous 100 Ko')
}

// Le sous-dossier d'origine (projets/, titres/, guests/) est conservé s'il est reconnu.
function folderOf(url: string): string {
  const parts = new URL(url).pathname.split('/')
  const parent = parts[parts.length - 2] ?? ''
  return ['projets', 'titres', 'guests'].includes(parent) ? parent : folder
}
const pathByUrl = new Map<string, string>()
const used = new Set<string>()
let failures = 0

for (const [i, url] of (urls as string[]).entries()) {
  const prefix = `pochette-${String(i + 1).padStart(3, '0')}.`
  const file = files.find((f) => f.startsWith(prefix))
  if (!file) {
    failures += 1
    console.error(`✗ ${prefix}* manquant (${url})`)
    continue
  }
  const sub = folderOf(url)
  let name = slug(url)
  for (let n = 2; used.has(`${sub}/${name}`); n++) name = `${slug(url)}-${n}`
  used.add(`${sub}/${name}`)
  try {
    const webp = await toWebp(
      await readFile(join(dir, file)),
      sub === 'guests' ? PORTRAIT_SIZE : SIZE,
    )
    const outDir = join('public', 'images', sub)
    await mkdir(outDir, { recursive: true })
    await writeFile(join(outDir, `${name}.webp`), webp)
    pathByUrl.set(url, `/images/${sub}/${name}.webp`)
    console.log(`✓ ${file} → ${sub}/${name}.webp (${Math.round(webp.length / 1024)} Ko)`)
  } catch (error) {
    failures += 1
    console.error(`✗ ${file} : ${(error as Error).message}`)
  }
}

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`
const columns = [
  ['tracks', 'cover_url'],
  ['projects', 'cover_url'],
  ['guests', 'image_url'],
] as const
const updates = [...pathByUrl].flatMap(([url, path]) =>
  columns.map(
    ([table, column]) =>
      `update public.${table} set ${column} = ${quote(path)} where ${column} = ${quote(url)};`,
  ),
)
await writeFile(
  join('supabase', 'restauration', 'pochettes.sql'),
  [
    '-- Généré par scripts/import-covers.ts : pochettes rapatriées dans public/images/.',
    "-- À exécuter une fois les images publiées par une release (sinon elles s'affichent cassées).",
    'begin;',
    ...updates,
    'commit;',
    '',
  ].join('\n'),
)

console.log(`${pathByUrl.size} image(s) écrite(s), ${failures} échec(s).`)
process.exit(failures ? 1 : 0)
