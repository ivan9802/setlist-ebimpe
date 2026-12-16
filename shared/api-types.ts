// Contrats des interfaces publiques (architecture §5.7, normatifs).
// Partagés par le navigateur et le Worker. Toute évolution incompatible crée une nouvelle
// fonction SQL (`get_stats_v2`) plutôt que de modifier un contrat existant (§5.7.3).

export type ProjectType = 'album' | 'ep' | 'single' | 'autre'
export type TrackType = 'solo' | 'collaboration' | 'freestyle' | 'autre'
export type ShareChannel = 'whatsapp' | 'native' | 'download' | 'copy'

/** Corps de `POST /api/submit`. */
export type SubmitRequest = {
  nickname: string
  trackIds: number[]
  guestIds: number[]
  noticeVersion: string
  idempotencyKey: string
  composeDurationS: number | null
  turnstileToken: string
  /** Champ piège : doit rester vide. */
  website: string
  /**
   * Défi affiché au moment de composer (ADR-011). Absent ou null : rattachement au défi actif
   * s'il y en a un. Un défi terminé, annulé ou inconnu est refusé (`challenge_closed`).
   */
  challengeId?: number | null | undefined
  /**
   * Sprint G5, ADR-012 : le titre voulu pour chaque guest, facultatif. Un duo par guest au plus ;
   * le guest est dans `guestIds`, le titre dans `trackIds`. Absent : comportement de la v2.
   */
  duos?: Duo[] | undefined
}

/** Un guest sur un titre de la set-list (ADR-012). */
export type Duo = { guestId: number; trackId: number }

export type SubmitResponse = { code: string }

/** Retour de `get_catalog()` : éléments actifs et champs publics seulement. */
export type Catalog = {
  campaign: {
    name: string
    eventLabel: string
    isOpen: boolean
    closesAt: string | null
    maxTracks: number
    maxGuests: number
    noticeVersion: string
  }
  projects: CatalogProject[]
  tracks: CatalogTrack[]
  guests: CatalogGuest[]
}

/** Limites de composition réglées par l'admin (RG-TRK-02, RG-GST-01). */
export type CampaignLimits = Pick<Catalog['campaign'], 'maxTracks' | 'maxGuests'>

export type CatalogProject = {
  id: number
  name: string
  type: ProjectType
  year: number | null
  coverUrl: string | null
}

export type CatalogTrack = {
  id: number
  projectId: number | null
  title: string
  type: TrackType
  /**
   * Artistes invités sur le morceau, affichés « feat. … » (champ `featured_artists`,
   * ajouté le 26/11 lors des maquettes, architecture §6.2). Absent du contrat §5.7.2 d'origine.
   */
  featuredArtists: string | null
  year: number | null
  durationS: number | null
  coverUrl: string | null
}

export type CatalogGuest = {
  id: number
  name: string
  category: string | null
  description: string | null
  imageUrl: string | null
  /** DEF-34 : portrait validé par l'admin, seul autorisé sur les images partagées. Absent : non. */
  imageShareable?: boolean
}

/** Retour de `get_stats()` : contenu de `stats_snapshot.payload`. Les tops valent null sous les seuils. */
export type Stats = {
  computedAt: string
  totals: { participations: number; trackSelections: number }
  topTracks: { trackId: number; title: string; selections: number; firstPositions: number }[] | null
  topOpeners: { trackId: number; title: string; firstPositions: number }[] | null
  guests: { guestId: number; name: string; selections: number; percent: number }[] | null
  byProject: { projectId: number | null; name: string; selections: number }[] | null
  /**
   * Sprint G5, ADR-012 : les 10 duos les plus demandés. null sous le seuil ; absent d'une réponse
   * antérieure au sprint G5.
   */
  duos?: RankedDuo[] | null | undefined
}

export type RankedDuo = {
  guestId: number
  guestName: string
  trackId: number
  title: string
  selections: number
}

/** Retour de `get_public_playlist(p_code)` ; null si le code est inconnu ou la set-list exclue. */
export type PublicPlaylist = {
  nickname: string
  createdAt: string
  tracks: {
    position: number
    title: string
    projectName: string | null
    /**
     * « feat. … » de la feuille, de la carte et de la page publique (maquettes 06, 07, 09).
     * Ajouté le 28/11 au contrat §5.7.2, comme `featuredArtists` du catalogue.
     */
    featuredArtists: string | null
  }[]
  /** `duoTrackTitle` : titre sur lequel l'auteur veut ce guest (ADR-012), absent sans duo. */
  guests: { name: string; duoTrackTitle?: string | undefined }[]
  /**
   * Défi auquel la set-list répond, ou null (contrats-defis.md §3.4). Optionnel : une copie servie
   * par un service worker d'avant le sprint 3 ne l'a pas.
   */
  challenge?: { id: number; title: string } | null | undefined
}

/**
 * État public d'un défi (ADR-010). `draft` et `cancelled` ne sortent jamais de la base vers le
 * public ; `active` et `completed` sont calculés à partir de l'heure, pas stockés.
 */
export type ChallengePublicStatus = 'scheduled' | 'active' | 'completed'

/** Un défi tel que le public le voit (`get_challenges`). Dates ISO 8601, affichées à Abidjan. */
/** Sur quoi porte un défi (sprint G3) : les titres (par défaut) ou les guests. */
export type ChallengeFocus = 'tracks' | 'guests'

/**
 * Type d'un défi (ADR-015, ADR-017). `setlist` : le compositeur. `poll` : une question configurée
 * par l'admin (source, minimum et maximum de choix). `guest_duel` et `entrance_song` : votes d'avant
 * le moteur, toujours lus mais plus créés (DEF-19). Les votes sont indépendants des set-lists (ADR-014).
 */
export const CHALLENGE_KINDS = ['setlist', 'guest_duel', 'entrance_song', 'poll'] as const
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number]
export type VoteChallengeKind = Exclude<ChallengeKind, 'setlist'>

/** ADR-017 : catalogue des options d'un vote. */
export type AnswerSource = 'tracks' | 'guests'
/** ADR-017 : `single` si `maxSelections` vaut 1, calculé par la base (pas de colonne). */
export type SelectionMode = 'single' | 'multiple'

/**
 * ADR-017 : règle de participation d'un vote. Null pour un défi `setlist` ; absente d'une réponse
 * antérieure au moteur (traiter alors comme un choix unique).
 */
export type SelectionRule = {
  answerSource?: AnswerSource | null
  minSelections?: number | null
  maxSelections?: number | null
  selectionMode?: SelectionMode | null
}

export type ChallengeSummary = SelectionRule & {
  id: number
  title: string
  description: string
  /** Absent d'une réponse antérieure au sprint G3 : traiter comme 'tracks'. */
  focus?: ChallengeFocus
  /** ADR-015. Absent d'une réponse antérieure aux votes : traiter comme 'setlist'. */
  kind?: ChallengeKind
  startsAt: string
  endsAt: string
  status: ChallengePublicStatus
  /**
   * Participations valides : des set-lists au dernier instantané (une minute de retard au plus)
   * pour `setlist`, des votes comptés dès leur dépôt pour les autres types (DEF-18). Des
   * participations, pas des personnes (ADR-016).
   */
  participations: number
}

/**
 * Retour de `get_challenges()`, servi par `GET /api/challenges`.
 * `current` : le défi `setlist` actif, s'il y en a un. `next` : le prochain défi `setlist`.
 * `history` : les défis terminés, du plus récent au plus ancien (30 au plus).
 * ADR-013 : `active` liste tous les défis actifs, tous types confondus, et `upcoming` les 10
 * prochains ; absents d'une réponse antérieure aux votes (lire alors `current` et `next`).
 */
export type Challenges = {
  computedAt: string
  current: ChallengeSummary | null
  next: ChallengeSummary | null
  history: ChallengeSummary[]
  active?: ChallengeSummary[]
  upcoming?: ChallengeSummary[]
}

/**
 * Une option d'un vote (ADR-014) : un guest ou un titre du catalogue. `label` est le nom du guest
 * ou le titre ; `detail`, la catégorie du guest ou le nom du projet du titre.
 */
export type ChallengeOption = {
  id: number
  position: number
  guestId: number | null
  trackId: number | null
  label: string
  detail: string | null
}

/**
 * Retour de `get_challenge_options(p_id)`, servi par `GET /api/challenges/:id/options` ; null (404)
 * si le défi est inconnu, brouillon, annulé ou de type `setlist`.
 */
export type ChallengeOptions = SelectionRule & {
  challengeId: number
  kind: VoteChallengeKind
  /** ADR-017 : la page de participation n'a besoin que de cet appel. Absents avant le moteur. */
  title?: string
  description?: string
  options: ChallengeOption[]
}

/**
 * Corps de `POST /api/challenges/:id/responses` (ADR-014, ADR-016, ADR-018). `optionIds` : les choix,
 * sans doublon, entre `minSelections` et `maxSelections` (vérifié par la base). `optionId` : corps
 * d'avant le moteur, gardé pour une SPA restée en cache ; il vaut `optionIds: [optionId]`.
 * Exactement l'un des deux.
 */
export type VoteRequest = {
  optionIds?: number[] | undefined
  optionId?: number | undefined
  /** UUID v4 tiré à chaque vote ; réutilisé seulement pour renvoyer une requête sans réponse. */
  idempotencyKey: string
  turnstileToken: string
  /** Champ piège : doit rester vide. */
  website: string
}

/**
 * Réponse au vote : 201 pour une participation créée, 200 pour une répétition de la même clé.
 * `optionIds` : les choix enregistrés (ceux de la première requête en cas de répétition), dans
 * l'ordre des options. `optionId` : le premier, pour les clients d'avant le moteur.
 */
export type VoteResponse = { optionIds: number[]; optionId: number }

/**
 * `POST /api/casting` (DEF-36) : un casting fait sans set-list, compté dans le top guests. Ni pseudo
 * ni autre donnée personnelle : seulement les guests, dans l'ordre de choix.
 */
export type CastingRequest = {
  guestIds: number[]
  /** UUID v4 ; réutilisé seulement pour renvoyer une requête restée sans réponse. */
  idempotencyKey: string
  turnstileToken: string
  /** Champ piège : doit rester vide. */
  website: string
}

/** 201 pour un casting compté, 200 pour une répétition de la même clé. */
export type CastingResponse = { counted: true }

/** Résultat d'une option, dans l'ordre des options (`position`), pas du classement. */
export type ChallengeOptionResult = {
  optionId: number
  label: string
  responses: number
  /**
   * Part des participations valides qui ont choisi l'option, arrondie au dixième (DEF-18). En
   * choix multiple, la somme dépasse 100.
   */
  percent: number
}

export type ChallengeRankedTrack = {
  trackId: number
  title: string
  selections: number
  firstPositions: number
}

/**
 * Retour de `get_challenge_stats(p_id)`, servi par `GET /api/challenges/:id/stats` ; null si le défi
 * est inconnu, brouillon ou annulé. Classements à null sous `RESULTS_THRESHOLD` (D-4), comme `Stats`.
 */
export type ChallengeStats = SelectionRule & {
  challengeId: number
  /** Pour un vote : l'heure de lecture des compteurs, tenus à chaque participation (DEF-18). */
  computedAt: string
  /** `selections` : choix des participations valides d'un vote ; absent pour `setlist`. */
  totals: { participations: number; trackSelections: number; selections?: number }
  /** Les `CHALLENGE_TOP_SIZE` premiers de `ranking`. */
  top: ChallengeRankedTrack[] | null
  /** `CHALLENGE_RANKING_SIZE` morceaux au plus ; même tri que `Stats.topTracks` (RG-RES-05). */
  ranking: ChallengeRankedTrack[] | null
  /**
   * Sprint G3 : part des set-lists du défi qui ont choisi chaque guest, même forme et même tri
   * que `Stats.guests`. null sous le seuil ; absent d'une réponse antérieure au sprint G3.
   */
  guests?: NonNullable<Stats['guests']> | null
  /** ADR-015. Absent d'une réponse antérieure aux votes : 'setlist'. */
  kind?: ChallengeKind
  /**
   * ADR-014 : résultats d'un vote, null sous `RESULTS_THRESHOLD` (seul `totals.participations`
   * est alors public). Absent pour un défi `setlist`. Pour un vote, `trackSelections` vaut 0.
   */
  options?: ChallengeOptionResult[] | null
}

/** Format du code public : 10 caractères Crockford base32 (RG-VAL-08). */
export const PUBLIC_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{10}$/
