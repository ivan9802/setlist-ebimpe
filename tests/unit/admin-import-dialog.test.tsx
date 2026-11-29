// Dialogue d'import CSV (maquette A3b) : ce que voit l'admin quand le fichier ne peut pas être lu
// ou qu'il est mal formé. Le parcours complet (aperçu, erreurs, import) est couvert en E2E.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ImportDialog } from '../../src/pages/admin/ImportDialog.tsx'
import { IMPORT_COLUMNS } from '../../shared/admin-contracts.ts'

const importCatalog = vi.hoisted(() => vi.fn())
vi.mock('../../src/features/admin/importCsv.ts', async (original) => ({
  ...(await original<typeof import('../../src/features/admin/importCsv.ts')>()),
  importCatalog,
}))

afterEach(() => importCatalog.mockReset())

function setup() {
  render(<ImportDialog open onClose={() => {}} onImported={() => {}} />)
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')
  if (!input) throw new Error('champ fichier absent')
  const choose = (file: File) => fireEvent.change(input, { target: { files: [file] } })
  return { choose }
}

const csv = (name: string, text: string) => new File([text], name, { type: 'text/csv' })

describe('ImportDialog', () => {
  it('lecture impossible : message clair et bouton rendu, plus de « Lecture… »', async () => {
    const { choose } = setup()
    const file = csv('catalogue.csv', '')
    file.text = () => Promise.reject(new DOMException('introuvable', 'NotFoundError'))
    choose(file)
    expect(
      await screen.findByText(
        'Impossible de lire ce fichier. Vérifie qu’il est toujours là, puis choisis-le de nouveau.',
      ),
    ).toBeTruthy()
    const button = screen.getByRole('button', { name: 'Choisir un fichier CSV' })
    expect(button.getAttribute('aria-busy')).toBeNull()
    expect(importCatalog).not.toHaveBeenCalled()
  })

  it('guillemet non fermé : « fichier mal formé » avec la ligne, rien n’est envoyé à la base', async () => {
    const { choose } = setup()
    choose(csv('catalogue.csv', `${IMPORT_COLUMNS.join(',')}\n,,,"Éclaté,solo,,,,,,\n`))
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Fichier mal formé : un guillemet ouvert ligne 2 n’est jamais refermé. Corrige-le, puis choisis le fichier de nouveau.',
    )
    expect(
      screen.getByRole('button', { name: 'Choisir un fichier CSV' }).getAttribute('aria-busy'),
    ).toBeNull()
    expect(importCatalog).not.toHaveBeenCalled()
  })
})
