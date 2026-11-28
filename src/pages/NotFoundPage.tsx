import { ButtonLink } from '../components/ui/Button.tsx'
import { t } from '../lib/messages.fr.ts'

/** Page 404 (maquette 12, DA §7.8) : informer, puis ramener vers l'accueil ou les résultats. */
export function NotFoundPage() {
  return (
    <section className="gutter-x pt-2 pb-16 lg:mx-auto lg:max-w-2xl lg:pt-8">
      <p
        aria-hidden="true"
        className="pt-5 font-display text-[9.5rem] leading-[0.8] font-black text-signal lg:text-[14rem]"
      >
        404
      </p>
      <h1 className="mt-10 font-display text-section leading-[0.89] font-black uppercase lg:text-section-l">
        {t.notFound.title}
      </h1>
      <p className="mt-4 text-[0.9375rem] leading-[1.45]">{t.notFound.text}</p>
      <div className="mt-6 flex flex-col gap-3">
        <ButtonLink to="/" fullWidth>
          {t.backHome}
        </ButtonLink>
        <ButtonLink to="/resultats" variant="secondary" fullWidth>
          {t.confirmation.results}
        </ButtonLink>
      </div>
    </section>
  )
}
