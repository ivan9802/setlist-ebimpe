// Rappel du défi en cours dans le compositeur, étapes 1 et 2 (ADR-010, maquette 20). L'étape 3
// le redit au-dessus du bouton de dépôt. Rien sans défi en cours : le parcours libre ne change pas.
import { useChallenges, useChallengeView } from '../../features/challenges/useChallenges.ts'
import { t } from '../../lib/messages.fr.ts'

export function ChallengeStrip() {
  const { data } = useChallenges()
  const view = useChallengeView(data)
  if (view.kind !== 'active') return null
  return (
    <p className="gutter-x border-b border-paper/10 py-2 text-caption">
      <span className="font-semibold tracking-[0.08em] text-signal uppercase">
        {t.challenge.eyebrow}
      </span>{' '}
      <span className="text-paper">{view.challenge.title}</span>
    </p>
  )
}
