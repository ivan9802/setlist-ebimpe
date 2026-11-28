// « Cette set-list n'est plus disponible » (maquette 07b, RG-PUB-02, architecture §5.8) : code
// inconnu, mal formé ou set-list exclue. La page reste utile : composer la sienne, ou voir les
// résultats. Partagé par /t/:code et /merci/:code.
import { t } from '../../lib/messages.fr.ts'
import { IndependenceNote } from '../layout/IndependenceNote.tsx'
import { ButtonLink } from '../ui/Button.tsx'

export function UnavailableSetlist() {
  return (
    <div className="gutter-x pt-10 pb-10 lg:mx-auto lg:max-w-2xl">
      <h1 className="font-display text-section leading-[0.89] font-black uppercase lg:text-section-l">
        {t.confirmation.unavailable}
      </h1>
      <p className="mt-11 max-w-prose text-[0.9375rem] leading-[1.45]">
        {t.confirmation.unavailableText}
      </p>
      <div className="mt-6 flex flex-col gap-3">
        <ButtonLink to="/composer/morceaux" fullWidth>
          {t.confirmation.compose}
        </ButtonLink>
        <ButtonLink to="/resultats" variant="secondary" fullWidth>
          {t.confirmation.results}
        </ButtonLink>
      </div>
      <IndependenceNote short className="mt-6" />
    </div>
  )
}
