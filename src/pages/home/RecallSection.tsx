// Séquence 5 · Rappel (maquette 01) : grand titre et les deux participations, puis le pied de page.
import { ButtonLink } from '../../components/ui/Button.tsx'
import { t } from '../../lib/messages.fr.ts'

export function RecallSection({ casting }: { casting: boolean }) {
  return (
    <section aria-labelledby="sequence-rappel" className="gutter-x pt-14">
      <h2 id="sequence-rappel" className="font-display text-recall font-black uppercase">
        {t.home.recallTitle[0]}
        <br />
        {t.home.recallTitle[1]}
      </h2>
      <div className="mt-8 flex max-w-md flex-col gap-3">
        <ButtonLink to="/composer/morceaux" fullWidth>
          {t.home.pathSetlist.cta}
        </ButtonLink>
        {casting && (
          <ButtonLink to="/casting" variant="secondary" fullWidth>
            {t.home.pathGuests.cta}
          </ButtonLink>
        )}
      </div>
    </section>
  )
}
