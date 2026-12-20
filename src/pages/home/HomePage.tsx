// Accueil (maquettes 01, 01b, 01c ; DA §7.1) : récit en 5 séquences, lu au défilement.
// Campagne close : l'ouverture devient « Les set-lists sont closes » et met en avant les
// résultats ; seules la tribune et le pied de page suivent (RG-CAM-02).
import { useRef } from 'react'
import { useCatalog } from '../../features/catalog/useCatalog.ts'
import { useStats } from '../../features/results/useStats.ts'
import { t } from '../../lib/messages.fr.ts'
import { CastingSection } from './CastingSection.tsx'
import { ChallengeSection } from './ChallengeSection.tsx'
import { MySetlistSection } from './MySetlistSection.tsx'
import { Opening } from './Opening.tsx'
import { RecallSection } from './RecallSection.tsx'
import { SheetSection } from './SheetSection.tsx'
import { StadiumSection } from './StadiumSection.tsx'
import { StickyCta } from './StickyCta.tsx'
import { TribuneSection } from './TribuneSection.tsx'
import { VotesSection } from './VotesSection.tsx'

export function HomePage() {
  const { catalog, limits } = useCatalog()
  const { data: stats } = useStats()
  const opening = useRef<HTMLElement>(null)

  const closed = catalog?.campaign.isOpen === false
  const participations = stats?.totals.participations ?? null
  const guests = catalog?.guests ?? []

  return (
    <>
      <Opening
        ref={opening}
        closed={closed}
        eventLabel={catalog?.campaign.eventLabel ?? t.home.eventLabel}
        participations={participations}
        casting={guests.length > 0}
        maxTracks={limits.maxTracks}
      />
      {/* Défi du jour, choix de la communauté, autres défis, ce qui est à partager, puis le détail
          des deux participations et le rappel. */}
      {!closed && <StadiumSection participations={participations} />}
      <ChallengeSection closed={closed} />
      <TribuneSection stats={stats} />
      <VotesSection />
      <MySetlistSection />
      {!closed && <SheetSection catalog={catalog} />}
      {!closed && guests.length > 0 && <CastingSection guests={guests} />}
      {!closed && <RecallSection casting={guests.length > 0} />}
      {!closed && <StickyCta watch={opening} participations={participations} />}
    </>
  )
}
