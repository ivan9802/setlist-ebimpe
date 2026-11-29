// Import CSV du catalogue (maquette A3b, CA-20) : lecture du fichier, messages d'erreur, essai à
// blanc puis import sur le faux Supabase (mêmes règles que admin_import_catalog).
import { describe, expect, it } from 'vitest'
import { IMPORT_COLUMNS } from '../../shared/admin-contracts.ts'
import {
  IMPORT_MODEL,
  describeIssue,
  errorLines,
  importCatalog,
  parseCatalogCsv,
} from '../../src/features/admin/importCsv.ts'
import { signIn } from '../../src/features/admin/auth.ts'
import { ADMIN_EMAIL, ADMIN_PASSWORD, FakeSupabase } from '../fixtures/admin.ts'
import { adminSession, fakeClient } from './admin-client.ts'

const HEADER = IMPORT_COLUMNS.join(',')

describe('lecture du CSV', () => {
  it('en-têtes, numéros de ligne du fichier, lignes vides ignorées, BOM retiré', () => {
    const csv = `\uFEFF${HEADER}\r\nAlbum Fictif,,,Éclaté,,Gazo,,,,,\r\n,,,,,,,,,,\r\n\r\n,,,Nouveau,solo,,,3:21,,,oui\r\n`
    const { rows, headers } = parseCatalogCsv(csv)
    expect(headers).toEqual([...IMPORT_COLUMNS])
    expect(rows.map((r) => r._line)).toEqual([2, 5])
    expect(rows[0]).toMatchObject({ projet: 'Album Fictif', titre: 'Éclaté', featuring: 'Gazo' })
  })

  it('numéros de ligne justes quand une cellule entre guillemets contient des retours à la ligne', () => {
    const csv = [
      HEADER,
      // Lignes 2 à 4 : le featuring tient sur trois lignes physiques.
      ',,,Premier,solo,"Invité A\r\nInvité B\nInvité C",,,,,',
      // Ligne 5.
      ',,,Deuxième,solo,,,,,,',
      // Ligne 6 vide, ignorée.
      '',
      // Lignes 7 et 8 : retour à la ligne dans une cellule en trop.
      ',,,Troisième,solo,,,,,,,"en\ntrop"',
      // Ligne 9.
      ',,,Quatrième,solo,,,,,,',
    ].join('\r\n')
    const { rows, malformed } = parseCatalogCsv(csv)
    expect(malformed).toBeNull()
    expect(rows.map((r) => [r.titre, r._line])).toEqual([
      ['Premier', 2],
      ['Deuxième', 5],
      ['Troisième', 7],
      ['Quatrième', 9],
    ])
    expect(rows[0]?.featuring).toBe('Invité A\r\nInvité B\nInvité C')
  })

  it('en-tête sur deux lignes : la première ligne de données suit', () => {
    const csv = '"titre\n",type_titre\nPremier,solo\nDeuxième,solo\n'
    expect(parseCatalogCsv(csv).rows.map((r) => r._line)).toEqual([3, 4])
  })

  it('guillemet non fermé : fichier mal formé, ligne où il s’ouvre', () => {
    const csv = [
      HEADER,
      ',,,Premier,solo,,,,,,',
      ',,,"Deuxième,solo,,,,,,',
      ',,,Troisième,solo,,,,,,',
    ].join('\n')
    expect(parseCatalogCsv(csv).malformed).toEqual({ line: 3, issue: 'unclosed' })
  })

  it('texte collé après un guillemet fermant : fichier mal formé', () => {
    const csv = [HEADER, ',,,"Premier" bis,solo,,,,,,'].join('\n')
    expect(parseCatalogCsv(csv).malformed).toEqual({ line: 2, issue: 'misplaced' })
  })

  it('cellules en trop ou en moins : pas « mal formé », la base les signale', () => {
    const csv = [HEADER, ',,,Court,solo', ',,,Long,solo,,,,,,,,'].join('\n')
    const { rows, malformed } = parseCatalogCsv(csv)
    expect(malformed).toBeNull()
    expect(rows.map((r) => r._line)).toEqual([2, 3])
  })

  it('détecte le point-virgule (CSV enregistré par Excel en français)', () => {
    const { rows } = parseCatalogCsv(`${IMPORT_COLUMNS.join(';')}\n;;;Titre;solo;;;;;;\n`)
    expect(rows[0]?.titre).toBe('Titre')
  })

  it('le modèle téléchargeable est celui de la documentation', () => {
    expect(IMPORT_MODEL.split(/\r?\n/)[0]).toBe(HEADER)
    expect(parseCatalogCsv(IMPORT_MODEL).rows).toHaveLength(3)
  })
})

describe('messages d’erreur (maquette A3b)', () => {
  it('en français, avec les valeurs attendues', () => {
    expect(describeIssue({ line: 19, field: 'titre', issue: 'required' })).toBe(
      'Le titre est vide.',
    )
    expect(
      describeIssue(
        { line: 6, field: 'type_titre', issue: 'invalid_value' },
        { type_titre: 'featuring' },
      ),
    ).toBe(
      '« featuring » n’est pas une valeur reconnue. Valeurs : solo, collaboration, freestyle, autre.',
    )
    expect(describeIssue({ line: 7, field: 'titre', issue: 'duplicate', detail: 3 })).toBe(
      'Ce titre apparaît déjà ligne 3 pour le même projet.',
    )
    expect(describeIssue({ line: 1, field: 'titel', issue: 'unknown_column' })).toContain(
      '« titel »',
    )
    expect(describeIssue({ line: 2, field: 'titre', issue: 'too_long', detail: 120 })).toBe(
      'Trop long : 120 caractères au plus.',
    )
  })

  it('lignes en erreur : sans l’en-tête ni les erreurs de fichier', () => {
    expect(
      errorLines([
        { line: 1, field: 'x', issue: 'unknown_column' },
        { line: 4, field: 'titre', issue: 'required' },
        { line: 4, field: 'annee', issue: 'out_of_range' },
        { line: null, field: null, issue: 'empty' },
      ]),
    ).toEqual(new Set([4]))
  })
})

describe('import sur le faux Supabase', () => {
  it('essai à blanc : compte sans rien écrire ; import : crée et met à jour', async () => {
    const fake = new FakeSupabase()
    const db = await adminSession(fake)
    const { rows } = parseCatalogCsv(
      [
        HEADER,
        // Existant, retrouvé sans tenir compte de la casse ni des accents : mis à jour.
        'album fictif,,,eclate,,Invité Test,,201,,,',
        // Existant, rien ne change.
        'Album Fictif,,,Nuit de stade,solo,,,,,,',
        // Nouveau projet et nouveau titre.
        'Mixtape Test,autre,2026,Nouveau son,collaboration,Artiste X,2026,3:21,1,,oui',
      ].join('\n'),
    )
    const tracksBefore = fake.tracks.length
    const dry = await importCatalog(rows, true, db)
    expect(dry).toEqual({
      ok: true,
      value: {
        ok: true,
        dryRun: true,
        projects: { created: 1, updated: 0 },
        tracks: { created: 1, updated: 1, unchanged: 1 },
      },
    })
    expect(fake.tracks).toHaveLength(tracksBefore)

    const done = await importCatalog(rows, false, db)
    expect(done.ok && done.value.ok && done.value.dryRun).toBe(false)
    expect(fake.tracks).toHaveLength(tracksBefore + 1)
    // L'import ne renomme jamais : « Éclaté » garde son titre.
    expect(fake.tracks.find((t) => t.id === 1)).toMatchObject({
      title: 'Éclaté',
      featured_artists: 'Invité Test',
      duration_seconds: 201,
    })
    const created = fake.tracks.at(-1)
    expect(created).toMatchObject({ title: 'Nouveau son', duration_seconds: 201 })
    expect(fake.projects.find((p) => p.id === created?.project_id)?.name).toBe('Mixtape Test')
    expect(fake.actions.at(-1)?.action).toBe('catalog_import')
  })

  it('tout ou rien : une ligne invalide bloque tout et renvoie chaque erreur', async () => {
    const fake = new FakeSupabase()
    const db = await adminSession(fake)
    const { rows } = parseCatalogCsv(
      [
        `${HEADER},bonus`,
        ',,,Valide,solo,,,,,,,',
        ',,,Mauvais type,featuring,,,,,,,',
        ',,,,solo,,,,,,,',
        ',,,Valide,solo,,,,,,,',
      ].join('\n'),
    )
    const result = await importCatalog(rows, false, db)
    expect(result.ok && !result.value.ok && result.value.errors).toEqual([
      { line: 1, field: 'bonus', issue: 'unknown_column' },
      { line: 3, field: 'type_titre', issue: 'invalid_value' },
      { line: 4, field: 'titre', issue: 'required' },
      { line: 5, field: 'titre', issue: 'duplicate', detail: 2 },
    ])
    expect(fake.tracks.some((t) => t.title === 'Valide')).toBe(false)
  })

  it('sans aal2 la base refuse', async () => {
    // Mot de passe seul (aal1) : RLS et require_admin() refusent.
    const db = fakeClient(new FakeSupabase())
    await signIn(db, ADMIN_EMAIL, ADMIN_PASSWORD)
    expect(await importCatalog([{ titre: 'X' }], true, db)).toEqual({
      ok: false,
      failure: 'forbidden',
    })
  })
})
