// Textes de l'espace d'administration (maquettes A1 à A7). Chargés avec le chunk admin seulement.
import type { AuthFailure } from '../../features/admin/auth.ts'
import type {
  AdminFailure,
  CampaignState,
  ExclusionReason,
  MatchMode,
  PeriodFilter,
  StatusFilter,
} from '../../features/admin/data.ts'

const plural = (n: number, one: string, many: string) => (n > 1 ? many : one)

export const a = {
  brand: 'HIMRA ULTRA',
  brandSub: 'Administration',
  documentTitle: 'Administration · HIMRA ULTRA',
  nav: 'Administration',
  signOut: 'Se déconnecter',
  loading: 'Chargement…',
  retry: 'Réessayer',
  save: 'Enregistrer',
  cancel: 'Annuler',
  previous: 'Précédent',
  next: 'Suivant',
  range: (from: string, to: string, total: string) => `${from}–${to} sur ${total}`,

  pages: {
    setlists: 'Set-lists',
    moderation: 'Modération',
    campaign: 'Campagne',
  },

  campaignPill: {
    open: 'Campagne ouverte',
    scheduled: 'Ouverture programmée',
    ended: 'Campagne terminée',
    closed: 'Campagne fermée',
  } satisfies Record<CampaignState, string>,

  failure: {
    forbidden: 'Ta session a expiré ou n’a plus les droits. Reconnecte-toi.',
    network: 'Pas de connexion. Vérifie ton réseau puis réessaie.',
    invalid: 'Une valeur est refusée par la base. Vérifie les champs.',
    conflict: 'Cet élément existe déjà.',
    not_found: 'Élément introuvable : il a peut-être été supprimé.',
    unknown: 'L’opération a échoué. Réessaie dans un instant.',
  } satisfies Record<AdminFailure, string>,

  login: {
    title: 'Espace admin',
    intro: 'Accès réservé à l’administrateur. Aucune inscription possible.',
    email: 'E-mail',
    password: 'Mot de passe',
    show: 'Afficher',
    hide: 'Masquer',
    showSr: 'Afficher le mot de passe',
    submit: 'Se connecter',
    submitting: 'Connexion…',
    step: 'Étape 1 sur 2. Un code de vérification sera demandé.',
    required: 'Saisis ton e-mail et ton mot de passe.',
    failure: {
      credentials: 'E-mail ou mot de passe incorrect.',
      code: 'Code incorrect ou expiré. Réessaie avec le nouveau code.',
      rate_limited: 'Trop de tentatives. Patiente quelques minutes avant de réessayer.',
      network: 'Connexion impossible. Vérifie ton réseau puis réessaie.',
      unknown: 'La connexion a échoué. Réessaie dans un instant.',
    } satisfies Record<AuthFailure, string>,
  },

  verify: {
    title: 'Vérification',
    intro: 'Saisis le code à 6 chiffres affiché dans ton application d’authentification.',
    code: 'Code de vérification',
    digit: (n: number) => `Chiffre ${n} sur 6`,
    submit: 'Vérifier le code',
    submitting: 'Vérification…',
    back: 'Retour',
    incomplete: 'Saisis les 6 chiffres du code.',
    note: 'Sans cette étape, la base refuse toute donnée d’administration (niveau aal2 exigé).',
  },

  enroll: {
    title: 'Sécuriser le compte',
    intro:
      'Première connexion : ajoute ce compte à ton application d’authentification (Google Authenticator, Microsoft Authenticator, Aegis…), puis saisis le code affiché.',
    qrAlt: 'QR code à scanner avec l’application d’authentification',
    secret: 'Ou saisis cette clé à la main :',
  },

  forbidden: {
    title: 'Accès refusé',
    text: (email: string) =>
      `Le compte ${email} n’a pas accès à l’administration. Connecte-toi avec le compte administrateur.`,
  },

  setlists: {
    title: 'Set-lists',
    search: 'Pseudo ou code (10 caractères)',
    status: 'Statut',
    period: 'Période',
    statusFilter: {
      all: 'Toutes',
      valid: 'Valides',
      excluded: 'Exclues',
    } satisfies Record<StatusFilter, string>,
    periodFilter: {
      '24h': 'Dernières 24 h',
      '7d': '7 derniers jours',
      all: 'Toute la campagne',
    } satisfies Record<PeriodFilter, string>,
    columns: ['Code', 'Pseudo', 'Déposée le', 'Titres', 'Guests', 'Durée', 'Statut', 'Actions'],
    valid: 'Valide',
    excluded: 'Exclue',
    view: 'Voir',
    exclude: 'Exclure',
    restore: 'Rétablir',
    viewSr: (code: string) => `Voir la set-list ${code}`,
    excludeSr: (code: string) => `Exclure la set-list ${code}`,
    restoreSr: (code: string) => `Rétablir la set-list ${code}`,
    empty: 'Aucune set-list ne correspond.',
    tableLabel: 'Set-lists déposées',
    hints:
      'Indices d’abus : durée de quelques secondes, rafales au même instant, pseudos en série. C’est l’admin qui décide : aucune exclusion n’est automatique.',
    excludeTitle: 'Exclure cette set-list ?',
    restoreTitle: 'Rétablir cette set-list ?',
    meta: (code: string, nickname: string, date: string, time: string) =>
      `${code} · pseudo ${nickname} · déposée le ${date} à ${time}`,
    reason: 'Motif',
    reasonRequired: 'Choisis un motif.',
    reasons: {
      insulting: 'Pseudo injurieux',
      impersonation: 'Usurpation',
      automated: 'Soumission automatisée',
      author_request: 'Demande de l’auteur',
      other: 'Autre',
    } satisfies Record<ExclusionReason, string>,
    comment: 'Commentaire (facultatif)',
    excludeNote:
      'La set-list sort des classements au prochain recalcul (moins d’une minute) et sa page publique affichera « plus disponible ». L’action est inscrite au journal et peut être annulée.',
    restoreNote:
      'La set-list revient dans les classements et sa page publique redevient visible. L’action est inscrite au journal.',
    excluded_toast: (code: string) => `Set-list ${code} exclue.`,
    restored_toast: (code: string) => `Set-list ${code} rétablie.`,
    detailTitle: (nickname: string) => `La set-list de ${nickname}`,
    detailTracks: 'Titres, dans l’ordre',
    detailGuests: 'Guests souhaités',
    detailNoGuest: 'Aucun guest.',
    detailReason: (reason: string) => `Exclue : ${reason}`,
    unknownItem: (id: number) => `Élément n° ${id} (introuvable)`,
    close: 'Fermer',
  },

  duration: (seconds: number | null) => {
    if (seconds === null) return '—'
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    if (m === 0) return `${s}\u00a0s`
    return `${m}\u00a0min ${String(s).padStart(2, '0')}\u00a0s`
  },

  moderation: {
    title: 'Modération',
    addTitle: 'Ajouter un terme',
    term: 'Terme',
    mode: 'Comparaison',
    modes: {
      word: 'Mot entier',
      substring: 'Contenu dans le pseudo',
    } satisfies Record<MatchMode, string>,
    modesShort: {
      word: 'mot entier',
      substring: 'contenu',
    } satisfies Record<MatchMode, string>,
    category: 'Catégorie',
    categories: {
      injure: 'Injure',
      injure_locale: 'Injure (nouchi)',
      injure_en: 'Injure (anglais)',
      haine: 'Haine',
      sexuel: 'Sexuel',
      usurpation: 'Usurpation',
    } as Record<string, string>,
    test: 'Tester',
    testing: 'Test…',
    add: 'Ajouter le terme',
    adding: 'Ajout…',
    termRequired: 'Saisis un terme.',
    testTitle: (n: number) => `Test sur les ${n} derniers pseudos`,
    testNone: 'Aucun de ces pseudos ne serait bloqué.',
    testHits: (n: number) => `Ce terme bloquerait ${n} ${plural(n, 'pseudo', 'pseudos')} :`,
    testAdvice: 'Si l’un d’eux semble légitime, essaie le mode « Mot entier ».',
    note: 'La liste n’est jamais envoyée au site public. Un ajout ne vaut que pour les nouvelles set-lists : cherche les anciennes dans « Set-lists ».',
    search: 'Chercher un terme',
    allCategories: 'Toutes catégories',
    categoryFilter: 'Filtrer par catégorie',
    columns: ['Terme', 'Mode', 'Catégorie', 'Ajouté le', 'Actions'],
    tableLabel: 'Termes interdits',
    remove: 'Retirer',
    removeSr: (term: string) => `Retirer le terme « ${term} »`,
    empty: 'Aucun terme ne correspond.',
    added_toast: (term: string) => `Terme « ${term} » ajouté.`,
    removed_toast: (term: string) => `Terme « ${term} » retiré.`,
  },

  campaign: {
    title: 'Campagne',
    state: {
      open: 'Ouverte',
      scheduled: 'Programmée',
      ended: 'Terminée',
      closed: 'Fermée',
    } satisfies Record<CampaignState, string>,
    since: (date: string, time: string) => `depuis le ${date} à ${time}`,
    opensOn: (date: string, time: string) => `ouverture programmée le ${date} à ${time}`,
    closesOn: (date: string, time: string) => `clôture programmée le ${date} à ${time}`,
    endedOn: (date: string, time: string) => `close depuis le ${date} à ${time}`,
    closedManual: 'fermée manuellement : aucune set-list n’est acceptée',
    closeNow: 'Clôturer maintenant',
    openNow: 'Ouvrir maintenant',
    fields: {
      campaignName: 'Nom de la campagne',
      eventLabel: 'Libellé de l’événement',
      eventDate: 'Date de l’événement',
      noticeVersion: 'Version de la notice',
      opensAt: 'Ouverture programmée',
      closesAt: 'Clôture programmée',
      maxTracks: 'Titres par set-list (max.)',
      maxGuests: 'Guests par set-list (max.)',
    },
    timeZone: 'Heure d’Abidjan (GMT).',
    note: 'Changer la version de la notice oblige les fans à relire les conditions avant de déposer. Une ouverture ou une clôture manuelle l’emporte sur la programmation.',
    invalid: {
      required: 'Champ obligatoire.',
      notice: 'Format attendu : 1.0 ou 1.2.3.',
      range: (min: number, max: number) => `Entre ${min} et ${max}.`,
      order: 'La clôture doit venir après l’ouverture.',
    },
    saving: 'Enregistrement…',
    saved: 'Paramètres enregistrés.',
    closeTitle: 'Clôturer la campagne ?',
    closeText:
      'Les nouvelles set-lists seront refusées avec un message. Les résultats sont figés et restent visibles 12 mois. L’accueil affichera « Les set-lists sont closes ».',
    close: 'Clôturer',
    openTitle: 'Ouvrir la campagne ?',
    openText:
      'Les fans peuvent déposer leur set-list dès maintenant. Une ouverture future ou une clôture déjà passée est effacée.',
    open: 'Ouvrir',
    closed_toast: 'Campagne clôturée.',
    opened_toast: 'Campagne ouverte.',
  },
}
