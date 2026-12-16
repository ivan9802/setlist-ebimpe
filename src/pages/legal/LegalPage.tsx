// Pages légales (maquettes 14, 15 et 16 ; DA §7.8 ; RG-JUR-01 à 05 ; CA-NF-11) : typographie
// éditoriale lisible, 68 caractères par ligne au plus. Les éléments à fournir par le porteur
// (identité de l'éditeur, contact…) sont signalés en ambre jusqu'à ce qu'ils soient remplis.
import { Link } from 'react-router'
import { useCampaign } from '../../features/catalog/useCatalog.ts'
import { legal } from '../../lib/messages.legal.fr.ts'

export type LegalKind = keyof typeof legal.pages

type Segment =
  string | { todo: string } | { to: string; text: string } | { href: string; text: string }

function renderSegment(segment: Segment, key: number) {
  if (typeof segment === 'string') return <span key={key}>{segment}</span>
  if ('todo' in segment) {
    return (
      <span key={key} className="text-warning">
        {segment.todo}
      </span>
    )
  }
  if ('href' in segment) {
    // Contact (mailto:) ou WhatsApp : lien externe, sans référent transmis.
    return (
      <a
        key={key}
        href={segment.href}
        className="underline underline-offset-4"
        {...(segment.href.startsWith('https:')
          ? { target: '_blank', rel: 'noopener noreferrer' }
          : {})}
      >
        {segment.text}
      </a>
    )
  }
  return (
    <Link key={key} to={segment.to} className="underline underline-offset-4">
      {segment.text}
    </Link>
  )
}

/** Version des textes, qui doit être celle de la campagne (RG-JUR-02). */
const DEFAULT_VERSION = '1.0'

export function LegalPage({ page }: { page: LegalKind }) {
  const content = legal.pages[page]
  const { campaign } = useCampaign()
  return (
    <article className="gutter-x pt-1 pb-12 lg:mx-auto lg:max-w-[68ch] lg:px-0 lg:pt-6">
      <p className="text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
        {legal.eyebrow}
      </p>
      <h1 className="mt-2 font-display text-[2.625rem] leading-[0.89] font-black uppercase lg:text-section-l">
        {content.title}
      </h1>
      {content.sections.map((section) => (
        <section key={section.title} className="mt-6">
          <h2 className="font-display text-[1.5rem] leading-[1.1] font-black">{section.title}</h2>
          {section.body.map((paragraph, i) => (
            <p key={i} className="mt-2 max-w-[68ch] text-[0.9375rem] leading-[1.45]">
              {(paragraph as readonly Segment[]).map(renderSegment)}
            </p>
          ))}
        </section>
      ))}
      <p className="mt-6 text-[0.75rem] text-muted">
        {legal.version(campaign?.noticeVersion ?? DEFAULT_VERSION)}
        {legal.updated}
      </p>
    </article>
  )
}
