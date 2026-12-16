// Constructeur de défis (ADR-017) : étapes, règles de chaque étape, corps envoyé, ordre des
// options ; et le formulaire du fan en choix multiple (VoteOptions), utilisé par l'aperçu.
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { VoteOptions } from '../../src/features/votes/VoteOptions.tsx'
import {
  builderIssues,
  firstInvalidStep,
  inputOf,
  moveItem,
  stepsOf,
  toBuilderForm,
  type BuilderForm,
} from '../../src/pages/admin/challenge-builder/form.ts'

const question = (patch: Partial<BuilderForm> = {}): BuilderForm => ({
  ...toBuilderForm(null),
  title: 'Trois sons',
  description: 'Choisis trois sons.',
  startsAt: '2030-01-01T18:00',
  endsAt: '2030-01-02T18:00',
  multiple: true,
  min: '3',
  max: '3',
  picks: { tracks: [4, 5, 6], guests: [] },
  ...patch,
})

describe('constructeur de défis', () => {
  it('nouveau défi : une question à quatre étapes ; une set-list n’en a qu’une', () => {
    expect(toBuilderForm(null)).toMatchObject({ kind: 'poll', source: 'tracks', multiple: false })
    expect(stepsOf('poll')).toEqual(['infos', 'catalog', 'rule', 'preview'])
    expect(stepsOf('setlist')).toEqual(['infos'])
  })

  it('corps envoyé : source et bornes pour une question, rien de tout ça pour une set-list', () => {
    expect(inputOf(question(), 7)).toMatchObject({
      id: 7,
      kind: 'poll',
      focus: 'tracks',
      answerSource: 'tracks',
      minSelections: 3,
      maxSelections: 3,
      startsAt: '2030-01-01T18:00:00.000Z',
    })
    expect(inputOf(question({ multiple: false }), null)).toMatchObject({
      minSelections: 1,
      maxSelections: 1,
    })
    const setlist = inputOf(question({ kind: 'setlist', focus: 'guests' }), null)
    expect(setlist).not.toHaveProperty('answerSource')
    expect(setlist.focus).toBe('guests')
  })

  it('brouillon tolérant, publication stricte, première étape en erreur', () => {
    const few = question({ picks: { tracks: [4, 5], guests: [] } })
    // Brouillon : 2 options et 3 choix exigés, accepté ; publication : la règle bloque.
    expect(firstInvalidStep(builderIssues(few, { publish: false }))).toBeNull()
    expect(builderIssues(few, { publish: true }).rule).toBe('max_over_options')
    expect(firstInvalidStep(builderIssues(few, { publish: true }))).toBe('rule')

    const one = question({ picks: { tracks: [4], guests: [] }, min: '1', max: '1' })
    expect(firstInvalidStep(builderIssues(one, { publish: false }))).toBeNull()
    expect(firstInvalidStep(builderIssues(one, { publish: true }))).toBe('catalog')

    expect(firstInvalidStep(builderIssues(question({ title: '' }), { publish: true }))).toBe(
      'infos',
    )
    expect(builderIssues(question({ min: '0' }), { publish: false }).rule).toBe('min_invalid')
    expect(builderIssues(question({ min: '4', max: '3' }), { publish: false }).rule).toBe(
      'max_below_min',
    )
  })

  it('changer de source garde les options de chaque source', () => {
    const f = question({ source: 'guests', picks: { tracks: [4, 5, 6], guests: [1, 2, 3] } })
    expect(inputOf(f, null).answerSource).toBe('guests')
    expect(builderIssues(f, { publish: true }).catalog).toBeNull()
  })

  it('ordre des options : monter, descendre, bornes sans effet', () => {
    expect(moveItem([1, 2, 3], 1, -1)).toEqual([2, 1, 3])
    expect(moveItem([1, 2, 3], 1, 1)).toEqual([1, 3, 2])
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3])
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3])
  })
})

describe('VoteOptions en choix multiple', () => {
  const options = [1, 2, 3, 4].map((id) => ({
    id,
    position: id,
    guestId: null,
    trackId: id,
    label: `Son ${id}`,
    detail: null,
  }))

  function Harness() {
    const [selected, setSelected] = useState<number[]>([])
    return (
      <VoteOptions options={options} selected={selected} onChange={setSelected} min={2} max={3} />
    )
  }

  it('cases à cocher, compteur, reste à faire, cases bloquées au maximum', () => {
    render(<Harness />)
    expect(screen.getByRole('group', { name: /Choisis de 2 à 3 réponses\. 0 \/ 3/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Son 1' }))
    expect(screen.getByText('Encore 1 choix.')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Son 2' }))
    expect(screen.getByText("C'est bon. Tu peux encore en ajouter 1.")).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Son 3' }))
    expect(screen.getByText('Maximum atteint.')).toBeTruthy()
    expect((screen.getByRole('checkbox', { name: 'Son 4' }) as HTMLInputElement).disabled).toBe(
      true,
    )
    fireEvent.click(screen.getByRole('checkbox', { name: 'Son 1' }))
    expect((screen.getByRole('checkbox', { name: 'Son 4' }) as HTMLInputElement).disabled).toBe(
      false,
    )
  })
})
