// Règles de gestion partagées par le navigateur et le Worker (cadrage §8).
// La base de données reste la référence : ces valeurs servent au confort et à la première validation.

/**
 * RG-TRK-01 et RG-TRK-02 : de 1 à MAX_TRACKS morceaux. MAX_TRACKS et MAX_GUESTS sont les plafonds
 * absolus (DEF-29, contraintes de la migration 20261215000100) ; l'admin règle la limite de la
 * campagne en dessous, 20 titres et 5 guests par défaut.
 */
export const MIN_TRACKS = 1
export const MAX_TRACKS = 30
export const DEFAULT_MAX_TRACKS = 20

/** RG-GST-01 : de 0 à MAX_GUESTS guests. */
export const MAX_GUESTS = 10
export const DEFAULT_MAX_GUESTS = 5

/** RG-PSE-02 : de 2 à 24 caractères après nettoyage. */
export const NICKNAME_MIN = 2
export const NICKNAME_MAX = 24

/** D-2 : durée de composition arrondie à 5 s et plafonnée à 3 600 s. */
export const COMPOSE_DURATION_STEP_S = 5
export const COMPOSE_DURATION_MAX_S = 3600

/** D-4 : seuils de publication des classements. */
export const RESULTS_THRESHOLD = 10
export const RESULTS_BY_PROJECT_THRESHOLD = 50

/** ADR-004 : sondage des résultats quand l'onglet est visible. */
export const STATS_POLL_INTERVAL_MS = 60_000

/** ADR-010 : longueurs du titre et de la consigne d'un défi (contraintes de `challenges`). */
export const CHALLENGE_TITLE_MIN = 3
export const CHALLENGE_TITLE_MAX = 80
export const CHALLENGE_DESCRIPTION_MAX = 400

/** ADR-010 : classement d'un défi (taille) et podium affiché en tête (top 5). */
export const CHALLENGE_RANKING_SIZE = 20
export const CHALLENGE_TOP_SIZE = 5

/** ADR-010 : durée de validité des lectures de défis dans la mémoire du Worker. */
export const CHALLENGES_TTL_MS = 30_000

/** ADR-015 : nombre d'options d'un vote, bornes incluses. */
export const GUEST_DUEL_OPTIONS = 2
export const ENTRANCE_SONG_OPTIONS_MIN = 2
export const ENTRANCE_SONG_OPTIONS_MAX = 20

/** ADR-017 : options d'une question (poll), bornes incluses, et choix au plus par participation. */
export const POLL_OPTIONS_MIN = 2
export const POLL_OPTIONS_MAX = 60
export const MAX_SELECTIONS = 60

/**
 * DEF-18 : résultats d'un vote gardés 5 s dans la mémoire du Worker. Les compteurs sont tenus à
 * chaque vote : ce cache fait l'essentiel du retard affiché, avec la relecture du navigateur.
 */
export const CHALLENGE_STATS_TTL_MS = 5_000

/** ADR-013 : clé de série d'un défi. */
export const SERIES_KEY_PATTERN = '^[a-z0-9_-]{1,40}$'

/**
 * DEF-14, ADR-019 : relecture des résultats d'un vote, en pause quand l'onglet est masqué. Avec le
 * cache de 5 s du Worker, un résultat affiché a 35 s au plus. DEF-37 (ANO-02) : 30 s au lieu de 10 s,
 * pour ménager le quota de 100 000 requêtes par jour de l'offre gratuite Workers.
 */
export const VOTE_STATS_POLL_INTERVAL_MS = 30_000
