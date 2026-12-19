// Seul endroit où un code d'erreur devient un texte affiché (architecture §4.2, ADR-008),
// et source unique des textes de l'interface (définition de « terminé », point 6).
// Ton de la DA §1.3 : tutoiement, phrases courtes, « set-list », vocabulaire de souhaits.
import type { ErrorCode } from '../../shared/errors.ts'

/** Contexte d'affichage : la même panne ne se dit pas pareil au chargement et à l'envoi. */
export type MessageContext = 'default' | 'load' | 'submit'

const TECHNICAL = 'Un problème technique est survenu. Tes choix sont gardés, réessaie.'

const ERRORS: Record<ErrorCode, string> = {
  validation: 'Quelque chose ne va pas dans ta set-list. Vérifie-la puis réessaie.',
  nickname_blocked: "Ce pseudo n'est pas accepté. Choisis-en un autre.",
  verification: "On n'a pas pu vérifier ta participation. Réessaie dans un instant.",
  closed: 'Les set-lists sont closes. Découvre les résultats.',
  challenge_closed:
    'Ce défi est terminé. Ta set-list est gardée : envoie-la pour le défi en cours.',
  inactive_items: 'Certains choix ne sont plus disponibles. Retire-les puis valide à nouveau.',
  notice_outdated: 'Les conditions ont été mises à jour. Relis-les avant de valider.',
  payload_too_large: TECHNICAL,
  rate_limited: "Trop d'envois depuis ta connexion. Attends une minute, tes choix sont gardés.",
  forbidden_origin: TECHNICAL,
  not_found: "Cette set-list n'est plus disponible.",
  unavailable: 'Le service est momentanément saturé. Tes choix sont gardés, réessaie.',
  network: 'Pas de réseau. Ta set-list est gardée ici, réessaie quand ça revient.',
  internal: TECHNICAL,
}

const TRANSIENT: ReadonlySet<ErrorCode> = new Set(['network', 'unavailable', 'internal'])

export function messageFor(code: ErrorCode, context: MessageContext = 'default'): string {
  if (context === 'submit' && TRANSIENT.has(code)) {
    return "Ta set-list n'est pas partie. Elle est gardée ici."
  }
  if (context === 'load' && TRANSIENT.has(code)) {
    return code === 'network'
      ? 'Pas de réseau. Réessaie quand ça revient.'
      : 'Impossible de charger les données pour le moment.'
  }
  return ERRORS[code]
}

const plural = (n: number, one: string, many: string) => (n <= 1 ? one : many)

/** Textes de l'interface, regroupés par écran. */
export const t = {
  independence:
    "Initiative indépendante de fans, sans lien officiel avec HIMRA ni avec l'organisation du concert.",
  skipLink: 'Aller au contenu',
  loading: 'Chargement…',
  retry: 'Réessayer',
  backHome: "Retour à l'accueil",

  /** Version courte de la mention, sous le bouton de l'ouverture (maquettes 01 et 01c). */
  independenceShort: 'Initiative indépendante de fans, sans lien officiel avec HIMRA.',

  header: {
    brand: 'HIMRA ULTRA',
    brandLabel: "HIMRA Ultra Tracklist Experience, retour à l'accueil",
    results: 'Résultats',
    casting: 'Casting',
    nav: 'Navigation principale',
  },

  footer: {
    legalNav: 'Informations légales',
    legal: 'Mentions légales',
    privacy: 'Confidentialité',
    terms: 'Conditions de participation',
    termsShort: 'Conditions',
    fullName: 'HIMRA ULTRA TRACKLIST EXPERIENCE',
    madeBy: "Réalisé par la team Akatsouki_47, étudiants de l'ESATIC.",
  },

  steps: {
    nav: 'Étapes de la composition',
    label: (current: number, total: number, name: string) => `${current} / ${total} · ${name}`,
    names: ['Morceaux', 'Guests', 'Récap'] as const,
    counter: (current: number, total: number) => `${current} / ${total}`,
    srCurrent: (current: number, total: number, name: string) =>
      `Étape ${current} sur ${total} : ${name}`,
    back: 'Retour',
    backTo: (name: string) => `Retour : ${name}`,
  },

  counter: {
    sr: (value: number, max: number, noun: string) => `${value} sur ${max} ${noun}`,
  },

  search: {
    clear: 'Effacer la recherche',
    results: (n: number) => (n === 0 ? 'Aucun titre' : `${n} ${plural(n, 'titre', 'titres')}`),
  },

  sheet: {
    open: 'Ouvrir ma set-list',
    collapse: 'Réduire la set-list',
    expand: 'Agrandir la set-list',
    close: 'Fermer la set-list',
  },

  button: {
    sending: 'Envoi…',
  },

  errorBoundary: {
    title: 'Un problème technique est survenu.',
    text: 'Recharge la page. Si tu composais une set-list, tes choix sont gardés sur ce téléphone.',
    action: 'Recharger',
  },

  notFound: {
    title: "Cette page n'est pas sur la set-list.",
    text: "Le lien est peut-être incomplet. Repars de l'accueil ou va voir ce que réclament les ULTRA.",
  },

  home: {
    // Séquence 1 · Ouverture (maquette 01)
    eventLabel: "26.12 · Stade d'Ebimpé",
    title: 'EBIMPÉ VA TREMBLER.',
    promise: "CE SOIR-LÀ, C'EST AUSSI TON SHOW.",
    /** Les deux participations, indépendantes : l'une, l'autre ou les deux. */
    paths: 'Deux façons de participer',
    pathSetlist: {
      kicker: 'Ta set-list',
      cta: 'Je compose ma set-list',
      line: (max: number) => `Jusqu'à ${max} titres. Dans ton ordre.`,
    },
    pathGuests: {
      kicker: 'Tes guests',
      cta: 'Je choisis mes guests',
      line: 'Qui veux-tu voir monter sur scène ?',
    },
    cta: 'Composer ma set-list',
    results: 'Voir les résultats',
    counterLabel: (n: number) =>
      plural(n, 'set-list déposée par les ULTRA', 'set-lists déposées par les ULTRA'),
    counterSr: (count: string, n: number) =>
      `${count} ${plural(n, 'set-list déposée', 'set-lists déposées')} par les ULTRA`,
    // Ebimpé se remplit : compte à rebours du jour J et stade en points lumineux
    stadium: {
      eyebrow: 'Jour J',
      title: 'EBIMPÉ SE REMPLIT.',
      days: 'jours',
      hours: 'heures',
      minutes: 'min',
      today: "C'EST AUJOURD'HUI.",
      countdownSr: (days: number, hours: number, minutes: number) =>
        `Jour J dans ${days} ${plural(days, 'jour', 'jours')}, ${hours} ${plural(hours, 'heure', 'heures')} et ${minutes} ${plural(minutes, 'minute', 'minutes')}.`,
      legend: (perPoint: number) => `Un point allumé, c'est ${perPoint} set-lists déposées.`,
      lit: (lit: string, n: number, total: string, perPoint: number) =>
        `${lit} ${plural(n, 'point allumé', 'points allumés')} sur ${total}. Un point, c'est ${perPoint} set-lists déposées.`,
    },
    // Séquence 2 · La feuille
    sheetEyebrow: 'Le principe',
    sheetTitle: ['TA FEUILLE.', 'TON ORDRE.'] as const,
    sheetLabel: 'EXEMPLE',
    sheetNote: (tracks: number, guests: number) =>
      guests > 0
        ? `Jusqu'à ${tracks} titres, dans l'ordre où tu veux les entendre. Jusqu'à ${guests} guests rêvés.`
        : `Jusqu'à ${tracks} titres, dans l'ordre où tu veux les entendre.`,
    // Séquence 3 · La tribune
    tribuneEyebrow: 'La tribune',
    tribuneTitle: 'CE QUE LES ULTRA RÉCLAMENT',
    tribuneTracks: 'Titres les plus demandés',
    tribuneGuests: 'Guests les plus demandés',
    tribuneLine: (selections: string, n: number, percent: string) =>
      `${selections} ${plural(n, 'set-list', 'set-lists')} · ${percent}`,
    tribuneNote: 'Classements mis à jour chaque minute. Visibles à partir de 10 set-lists.',
    tribuneWaiting: 'Les premières set-lists arrivent. Sois dans les premiers.',
    // Séquence 4 · Le casting
    castingEyebrow: 'Le casting',
    castingTitle: 'TON CASTING RÊVÉ',
    castingNote: 'Des souhaits de fans, pas une annonce de programmation.',
    castingSr: (names: string) => `Guests proposés : ${names}.`,
    castingCta: 'Choisir mes guests',
    castingPitch:
      'Pas besoin de composer une set-list : choisis tes guests, signe avec ton pseudo, partage ta story.',
    castingInSetlist: 'Ou les ajouter à une set-list complète',
    // Séquence 5 · Rappel et barre collante (maquette 01b)
    recallTitle: ['À TOI DE', 'JOUER.'] as const,
    // Set-list déjà déposée depuis cet appareil
    mySetlist: {
      eyebrow: 'Ta set-list',
      title: (date: string) => `Déposée le ${date}`,
      text: 'Retrouve-la pour la partager ou télécharger son image.',
      action: 'Revoir et partager',
    },
    stickyCta: 'Composer',
    stickyLabel: 'set-lists',
    // Campagne close (maquette 01c)
    closedTitle: 'LES SET-LISTS SONT CLOSES.',
    closedHook: 'Merci aux ULTRA. Voici ce que la communauté a réclamé.',
    closedCounterLabel: (n: number) => plural(n, 'set-list déposée', 'set-lists déposées'),
  },

  playlist: {
    castingLabel: 'Mon casting',
    feat: (artists: string) => `feat. ${artists}`,
    title: 'Ma set-list',
    castingNext: 'Étape suivante',
    help: "Glisse une ligne pour changer l'ordre, ou utilise les flèches.",
    helpDesktop:
      "Glisse une ligne pour changer l'ordre. Au clavier : Espace pour saisir, flèches pour déplacer.",
    empty: 'Ta set-list est vide. Ajoute des titres depuis la liste.',
    full: 'Ta set-list est pleine. Retire un titre pour en mettre un autre.',
    needOne: 'Ajoute au moins un titre pour continuer.',
    continue: 'Continuer',
    collapse: 'Réduire la set-list',
    open: 'Ouvrir ma set-list',
    moveUp: (title: string) => `Monter ${title}`,
    moveDown: (title: string) => `Descendre ${title}`,
    remove: (title: string) => `Retirer ${title}`,
    dragHandle: (title: string) => `Déplacer ${title}`,
    moved: (title: string, position: number, total: number) =>
      `${title} déplacé en position ${position} sur ${total}.`,
    removed: (title: string) => `${title} retiré de ta set-list.`,
    // Annonces du glisser-déposer (dnd-kit), en français (DA §10).
    dnd: {
      instructions:
        'Pour déplacer un titre, appuie sur Espace ou Entrée, utilise les flèches haut et bas, puis Espace ou Entrée pour le déposer. Échap annule.',
      start: (title: string, position: number, total: number) =>
        `${title} saisi, en position ${position} sur ${total}.`,
      over: (title: string, position: number, total: number) =>
        `${title} amené en position ${position} sur ${total}.`,
      end: (title: string, position: number, total: number) =>
        `${title} déposé en position ${position} sur ${total}.`,
      cancel: (title: string, position: number) =>
        `Déplacement annulé. ${title} reste en position ${position}.`,
    },
  },

  tracks: {
    castingOnly: 'Juste tes guests ?',
    castingOnlyLink: 'Ta carte casting',
    title: 'CHOISIS TES TITRES',
    search: 'Chercher un titre',
    searchPlaceholder: 'Titre, featuring, album…',
    filters: 'Filtrer les titres',
    all: 'Tous',
    /** Classement public (get_stats), affiché dès 10 set-lists. */
    popular: 'Les plus choisis',
    clearFilters: 'Effacer les filtres',
    types: { solo: 'Solo', collaboration: 'Collaboration', freestyle: 'Freestyle', autre: 'Autre' },
    add: 'Ajouter',
    added: 'Ajouté',
    full: 'Set-list pleine',
    noResult: (query: string) => `Aucun titre ne correspond à « ${query} ».`,
    noResultHelp: "Vérifie l'orthographe, ou cherche un mot du titre, un featuring ou un album.",
    noResultFiltered: 'Aucun titre ne correspond à ces filtres.',
    clearSearch: 'Effacer la recherche',
    loadError: 'Impossible de charger les titres.',
    // Le brouillon ne garde que des identifiants : un titre retiré du catalogue n'a plus de nom.
    unavailable: (tracks: number, guests: number) => {
      const parts = [
        tracks === 1 ? 'Un titre' : tracks > 1 ? `${tracks} titres` : '',
        guests === 1 ? 'un guest' : guests > 1 ? `${guests} guests` : '',
      ].filter(Boolean)
      const many = tracks + guests > 1
      const subject = parts.join(' et ')
      return `${subject.charAt(0).toUpperCase()}${subject.slice(1)} ${many ? 'ne sont plus disponibles. Ils ont été retirés' : "n'est plus disponible. Il a été retiré"} de ta set-list.`
    },
    coverAlt: (project: string) => `Pochette de ${project}`,
  },

  guests: {
    title: 'Les guests que je veux voir sur scène',
    note: 'Ce sont des souhaits de fans, pas une annonce.',
    list: 'Guests proposés',
    noun: 'guests',
    inCasting: 'Dans mon casting',
    add: 'Ajouter',
    full: 'Casting complet',
    fullHelp: 'Ton casting est complet. Retire un guest pour en choisir un autre.',
    skip: 'Passer cette étape',
    continue: 'Continuer',
    /** Arrivée directe depuis l'accueil, set-list encore vide : la suite, ce sont les titres. */
    needTracks: 'Choisir mes titres',
    loadError: 'Impossible de charger les guests.',
    /**
     * Après un choix, l'avis des Ultras (get_stats, dès 10 set-lists) : un souhait partagé, jamais
     * une annonce (RG-GST-05). Le choix du fan n'est pas encore compté, d'où « aussi ».
     */
    /** Fiche d'un guest (sprint G2) : bouton « i » de la carte et dialogue. */
    about: (name: string) => `À propos de ${name}`,
    close: 'Fermer',
    addToCasting: 'Ajouter à mon casting',
    removeFromCasting: 'Retirer de mon casting',
    wish: 'Un souhait de fans : sa présence n’est ni annoncée ni confirmée.',
    crowd: (percent: number) =>
      percent < 1
        ? 'Moins de 1\u00a0% des Ultras le veulent aussi'
        : `${percent}\u00a0% des Ultras le veulent aussi`,
  },

  // Défis quotidiens (ADR-010, maquette 19) : bloc de l'accueil et rappel dans le compositeur.
  challenge: {
    eyebrow: 'Défi du jour',
    motto: 'Un jour, un défi. Les Ultras décident.',
    status: { upcoming: 'À venir', active: 'En cours', completed: 'Terminé' },
    until: (date: string, time: string) => `Jusqu'au ${date} à ${time}`,
    opensOn: (date: string, time: string) => `Ouvre le ${date} à ${time}`,
    endedOn: (date: string, time: string) => `Terminé le ${date} à ${time}`,
    count: (count: string, n: number) =>
      `${count} ${plural(n, 'set-list pour ce défi', 'set-lists pour ce défi')}`,
    countSr: (count: string, n: number) =>
      `${count} ${plural(n, 'set-list déposée', 'set-lists déposées')} pour ce défi`,
    cta: 'RELEVER LE DÉFI',
    /** Sprint G3 : défi sur les guests, rappel dans le bandeau de l'étape Titres. */
    guestsFocus: 'Ce défi se joue sur tes guests',
    guestsFocusLink: 'Aller aux guests',
    upcomingNote: 'En attendant, ta set-list libre compte déjà dans les résultats.',
    results: 'Voir les résultats',
    resultsActive: 'Voir les résultats du défi',
    allChallenges: 'Résultats par défi',
    reminder: 'Ta set-list répond au défi :',
    retryCurrent: 'Envoyer pour le défi en cours',
    retryFree: 'Envoyer sans défi',
  },

  /** Défis de vote (ADR-013 à ADR-016) : duel de guests et chanson d'entrée. */
  vote: {
    kind: {
      guest_duel: 'Duel de guests',
      entrance_song: "Chanson d'entrée",
      poll: 'Question des Ultras',
    },
    /** ADR-017 : consigne d'une question, selon ses bornes. */
    rule: (min: number, max: number) =>
      max === 1
        ? 'Choisis une réponse.'
        : min === max
          ? `Choisis exactement ${min} réponses.`
          : `Choisis de ${min} à ${max} réponses.`,
    /** Compteur visible d'un choix multiple, « 1 / 3 ». */
    counter: (n: number, max: number) => `${n} / ${max}`,
    /** Ce qu'il reste à faire, annoncé aux lecteurs d'écran à chaque choix. */
    remaining: (n: number, min: number, max: number) =>
      n < min
        ? `Encore ${min - n} ${plural(min - n, 'choix', 'choix')}.`
        : n < max
          ? `C'est bon. Tu peux encore en ajouter ${max - n}.`
          : 'Maximum atteint.',
    sectionTitle: 'Votes en cours',
    sectionIntro: 'Un choix, un geste. Tu peux voter autant de fois que tu veux.',
    cta: 'VOTER',
    count: (count: string, n: number) => `${count} ${plural(n, 'participation', 'participations')}`,
    until: (date: string, time: string) => `Jusqu'au ${date} à ${time}`,
    legend: 'Ton choix',
    versus: 'contre',
    vs: 'VS',
    rank: (n: number) => `Choix ${n}`,
    picked: 'Mon choix',
    myPick: (labels: string) => `Ta sélection : ${labels}`,
    submit: 'Valider mon vote',
    sending: 'Envoi…',
    choose: 'Choisis une option avant de valider.',
    chooseAtLeast: (min: number) => `Choisis au moins ${min} réponses avant de valider.`,
    countError:
      'Le nombre de choix ne correspond plus à la consigne. Vérifie ta sélection et valide à nouveau.',
    multipleNote: 'Plusieurs réponses possibles : le total des pourcentages dépasse 100 %.',
    doneTitle: 'Ton choix est fait',
    doneChoice: (labels: readonly string[]) =>
      labels.length > 1 ? `Tes choix : ${labels.join(', ')}` : `Ton choix : ${labels[0] ?? ''}`,
    again: 'VOTER ENCORE',
    otherTitle: 'Les autres défis en cours',
    noOther: 'Aucun autre défi en cours pour l’instant.',
    againNote: 'Tu peux voter à nouveau : chaque participation compte.',
    alsoLabel: 'Participer autrement',
    alsoSetlist: 'Composer ma set-list',
    alsoGuests: 'Choisir mes guests',
    results: 'Voir les résultats',
    participationsNote: 'Les résultats comptent des participations, pas des personnes.',
    guestsNote: 'Ce sont des souhaits de fans, pas une annonce.',
    closed: 'Ce vote est terminé. Merci pour ta participation.',
    upcoming: (date: string, time: string) => `Ce vote ouvre le ${date} à ${time}.`,
    closedError: 'Ce vote vient de se terminer : ton choix n’a pas été compté.',
    optionError: "Cette option n'est plus proposée. Recharge la page et choisis à nouveau.",
    loadError: 'Impossible de charger ce vote.',
    notFoundTitle: 'Vote introuvable',
    notFound: "Ce vote n'existe pas ou n'est plus public.",
    allChallenges: 'Tous les défis',
    resultsTitle: 'Résultats du vote',
    waiting: (count: string, n: number) =>
      `${count} ${plural(n, 'participation', 'participations')} pour l'instant. La répartition s'affiche à partir de 10.`,
    noEntries: 'Aucune participation pour le moment.',
    line: (percent: string, count: string) => `${percent} · ${count}`,
    lineSr: (percent: string, count: string, n: number) =>
      `${percent}, ${count} ${plural(n, 'participation', 'participations')}`,
  },

  /** /casting : guests comptés (DEF-36), pseudo seulement sur la carte, sur le téléphone. */
  casting: {
    eyebrow: 'Ton casting rêvé',
    title: 'QUI VEUX-TU VOIR SUR SCÈNE ?',
    intro:
      'Si tu pouvais choisir les artistes aux côtés de HIMRA à Ebimpé, qui inviterais-tu ? Pas besoin de set-list.',
    local: 'Tes guests comptent dans le top des Ultras. Ton pseudo, lui, reste sur ton téléphone.',
    sending: 'Envoi…',
    search: 'Chercher un artiste',
    searchPlaceholder: 'Nom de l’artiste',
    noMatch: (q: string) => `Aucun artiste ne correspond à « ${q} ».`,
    left: (n: number) =>
      n === 0 ? 'Casting complet' : n === 1 ? 'Encore 1 choix' : `Encore ${n} choix`,
    next: 'Voir mon casting',
    recapTitle: 'TON CASTING EST PRÊT ?',
    recapIntro: 'Dans l’ordre où tu les as choisis. Le premier est en tête de ta carte.',
    recapLabel: 'Mon casting, dans l’ordre',
    remove: (name: string) => `Retirer ${name}`,
    back: 'Modifier mes choix',
    home: "Retour à l'accueil",
    nickname: 'Ton pseudo',
    nicknameHelp: 'Écrit seulement sur ta carte : il reste sur ton téléphone.',
    nicknameRequired: 'Choisis un pseudo pour signer ta carte.',
    needGuest: 'Choisis au moins un guest.',
    create: 'Valider mon casting',
    readyEyebrow: 'Ta carte casting',
    readyTitle: 'TON CASTING EST ENREGISTRÉ.',
    previewAlt: (nickname: string, n: number) =>
      `Aperçu de ta carte : le casting de ${nickname}, ${n} ${plural(n, 'guest', 'guests')}.`,
    download: 'Télécharger ma story',
    edit: 'Modifier mon casting',
    fullSetlist: 'Composer ma set-list',
    fullSetlistNote: 'Une autre participation, facultative : les titres que tu veux entendre.',
    shareText: (url: string) =>
      `Mon casting rêvé pour HIMRA au stade d'Ebimpé. Fais le tien : ${url}`,
    fileName: 'mon-casting-himra.png',
  },

  recap: {
    title: 'Signe ta set-list',
    sheetLabel: 'Ta set-list',
    editTracks: 'Modifier les titres',
    editGuests: 'Modifier les guests',
    nickname: 'Ton pseudo',
    nicknameHelp: 'Ce nom sera public sur ta carte. Pas de nom complet ni de numéro.',
    consent: {
      before: 'En déposant, tu acceptes les ',
      terms: 'conditions de participation',
      between: ' et la ',
      privacy: 'notice de confidentialité',
      after: '.',
    },
    submit: 'Déposer ma set-list',
    /** Champ piège (RT-6) : invisible, ignoré par les lecteurs d'écran, laissé vide. */
    honeypot: 'Laisse ce champ vide',
    empty: 'Ta set-list est vide. Ajoute au moins un titre avant de la déposer.',
    chooseTracks: 'Choisir mes titres',
    removeAndRetry: 'Retirer et réessayer',
    results: 'Voir les résultats',
    readTerms: 'Relire les conditions',
    loadError: 'Impossible de charger ta set-list.',
    inactive: (names: string[]) =>
      names.length === 1
        ? `${names[0]} n'est plus disponible. Retire-le puis valide à nouveau.`
        : `${names.join(', ')} ne sont plus disponibles. Retire-les puis valide à nouveau.`,
  },

  confirmation: {
    eyebrow: "C'est déposé",
    title: 'Ta set-list est sur scène.',
    sheetHeading: (nickname: string) => `La set-list de ${nickname}`,
    moreTracks: (n: number) => (n === 1 ? '+ 1 autre titre' : `+ ${n} autres titres`),
    lessTracks: 'Réduire',
    codeLabel: 'Code',
    copyCode: 'Copier',
    copyCodeLabel: (code: string) => `Copier le code ${code}`,
    codeCopied: 'Code copié.',
    results: 'Voir les résultats',
    restart: 'COMPOSER UNE NOUVELLE SET-LIST',
    restartNote: 'Une nouvelle set-list, comptée à part. Celle-ci reste déposée.',
    sheetToggle: 'Ma set-list en texte et son code',
    resultsTitle: 'Les résultats des Ultras',
    allResults: 'Voir tous les résultats',
    loadError: 'Impossible de charger ta set-list.',
    unavailable: "Cette set-list n'est plus disponible.",
    /** Maquette 07b. */
    unavailableText:
      'Elle a été retirée par son auteur ou par la modération. Compose la tienne : il suffit de deux minutes.',
    compose: 'Composer ma set-list',
    castingTitle: 'Et tes guests ?',
    castingText: 'Les artistes que tu veux voir sur scène, sur une carte à partager. Facultatif.',
    castingCta: 'Choisir mes guests',
  },

  /** Bandeau hors connexion (maquette 11). */
  offline: 'Hors connexion. Ta set-list reste gardée ici.',

  /** Résultats, /resultats (maquettes 08, 08b et 11 ; UC-09 ; RG-RES-01 à 07). */
  results: {
    eyebrow: 'Résultats',
    title: 'La tribune',
    participations: (n: number) => plural(n, 'set-list', 'set-lists'),
    trackSelections: (n: number) => plural(n, 'titre choisi', 'titres choisis'),
    tabs: 'Classements',
    tracksTab: 'Titres',
    guestsTab: 'Guests',
    tracksList: 'Titres les plus demandés',
    guestsList: 'Guests les plus demandés',
    line: (selections: string, percent: string) => `${selections} · ${percent}`,
    lineSr: (selections: string, n: number, percent: string) =>
      `${selections} ${plural(n, 'set-list', 'set-lists')}, ${percent}`,
    /** DEF-36 : un guest est choisi dans une set-list ou dans un casting. */
    guestLineSr: (selections: string, n: number, percent: string) =>
      `${selections} ${plural(n, 'choix', 'choix')}, ${percent}`,
    updated: (time: string) => `Mis à jour à ${time}`,
    refresh: 'Actualiser',
    offline: (time: string) => `Hors connexion · mis à jour à ${time}`,
    refreshFailed: (time: string) => `Actualisation impossible · mis à jour à ${time}`,
    stale: 'Les derniers chiffres restent affichés.',
    /** RG-RES-07. */
    transparency:
      "Ces classements reflètent les set-lists et les castings déposés ici, pas l'avis de tous les fans.",
    openers: "Titres d'ouverture · top 5 en position 1",
    openerSr: (title: string, count: string) => `${title}, ${count} fois en ouverture`,
    byProject: 'Par projet',
    projectSelections: (count: string, n: number) =>
      `${count} ${plural(n, 'sélection', 'sélections')}`,
    guestsNote:
      'Pourcentage des participations (set-lists et castings) qui ont choisi ce guest. Ce sont des souhaits de fans, pas une annonce de programmation.',
    waitingTitle: 'Les premiers résultats arrivent bientôt.',
    waitingText: (count: string, n: number) =>
      `${count} ${plural(n, 'set-list déposée', 'set-lists déposées')}. Le classement s'affiche dès la 10e.`,
    compose: 'Composer',
    composeLong: 'Composer ma set-list',
    share: 'Partager',
    shareTitle: 'La tribune des ULTRA',
    shareText: (url: string) => `Ce que les ULTRA réclament pour Ebimpé : ${url}`,
    loadError: 'Impossible de charger les résultats.',
  },

  /** Résultats d'un défi, /defis/:id, et liste des défis, /defis (maquette 22). */
  challengeResults: {
    eyebrow: 'Résultats du défi',
    indexTitle: 'Les défis',
    indexIntro: 'Un jour, un défi. Les Ultras décident.',
    current: 'En cours',
    next: 'À venir',
    history: 'Défis terminés',
    empty: 'Aucun défi publié pour le moment.',
    /** Des défis terminés, mais aucun en cours ni à venir. */
    noneOpen: 'Aucun défi en cours pour le moment.',
    top: 'Top 5 du défi',
    ranking: 'Suite du classement',
    rankingSr: 'Classement du défi, places 6 à 20',
    waitingText: (count: string, n: number) =>
      `${count} ${plural(n, 'set-list déposée', 'set-lists déposées')} pour ce défi. Le classement s'affiche dès la 10e.`,
    noEntries: 'Aucune set-list pour ce défi.',
    guests: 'Les guests du défi',
    guestsNote: 'Des souhaits de fans, pas une annonce.',
    notFoundTitle: 'Défi introuvable',
    notFound: "Ce défi n'existe pas ou n'est plus public.",
    allChallenges: 'Tous les défis',
    globalResults: 'Résultats de la campagne',
    loadError: 'Impossible de charger les résultats de ce défi.',
    open: (title: string) => `Résultats du défi ${title}`,
  },

  /** Set-list partagée, /t/:code (maquette 07, UC-10, RG-PUB-01). */
  publicPlaylist: {
    eyebrow: 'Set-list partagée',
    title: (nickname: string) => `La set-list de ${nickname}`,
    date: (date: string) => `Déposée le ${date}`,
    /** RG-GST-05 : les guests sont des souhaits, jamais des participants annoncés. */
    guestsNote: (nickname: string) =>
      `Guests souhaités par ${nickname} : des souhaits de fan, pas une annonce.`,
    compose: 'Composer ma set-list',
    share: 'Partager',
    /** Ouverte depuis l'appareil qui l'a déposée. */
    mine: "C'est ta set-list : partage-la ou télécharge son image.",
    shareText: (nickname: string, url: string) =>
      `La set-list de ${nickname} pour HIMRA à Ebimpé. Compose la tienne : ${url}`,
    loadError: 'Impossible de charger cette set-list.',
  },

  share: {
    previewPending: 'Ta carte se prépare…',
    previewError: "L'aperçu n'a pas pu être créé. Les boutons ci-dessous réessaient.",
    /** Aperçu de la carte d'une set-list (DEF-32) ; la feuille en texte suit, repliée. */
    previewAlt: (nickname: string, tracks: number, guests: number) =>
      `Aperçu de ta carte : la set-list de ${nickname}, ${tracks} ${plural(tracks, 'titre', 'titres')}${guests > 0 ? ` et ${guests} ${plural(guests, 'guest', 'guests')}` : ''}.`,
    whatsapp: 'Partager sur WhatsApp',
    native: 'Partager',
    /** Partage natif de l'image (statut WhatsApp, story), sur les téléphones qui le permettent. */
    shareImage: "Partager l'image",
    shareImageBusy: 'Image en préparation…',
    image: 'Image',
    imageLabel: "Télécharger l'image de ma set-list",
    imageBusy: 'Image…',
    story: 'Story',
    storyLabel: "Télécharger l'image au format story",
    link: 'Lien',
    linkLabel: 'Copier le lien de ma set-list',
    linkCopied: 'Lien copié.',
    copyFailed: 'Impossible de copier. Appuie longuement sur le lien pour le copier.',
    imageFailed: "L'image n'a pas pu être créée. Partage le lien à la place.",
    /** RG-PAR-02 : le lien et une invitation à composer la sienne. */
    text: (url: string) =>
      `Ma set-list pour HIMRA à Ebimpé est déposée. Compose la tienne : ${url}`,
    title: (nickname: string) => `La set-list de ${nickname}`,
    fileName: (code: string) => `ma-set-list-${code}.png`,
    storyFileName: (code: string) => `ma-set-list-${code}-story.png`,
    /** Sprint G4 : story centrée sur les guests, proposée dès qu'un guest est choisi. */
    castingStory: 'Story de mon casting',
    castingStoryLabel: 'Télécharger la story de mon casting',
    castingFileName: (code: string) => `mon-casting-${code}-story.png`,
  },

  /** Carte 1 080 × 1 350 (maquette 09, RG-PAR-01). */
  card: {
    eyebrow: "HIMRA ULTRA · 26.12 · Stade d'Ebimpé",
    title: 'La set-list de',
    compose: 'Compose la tienne :',
    challenge: (title: string) => `Défi : ${title}`,
    /** Nombre de titres et de guests de la set-list, sur la carte (DEF-33). */
    counts: (tracks: number, guests: number) =>
      `${tracks} titre${tracks > 1 ? 's' : ''}${guests > 0 ? ` · ${guests} guest${guests > 1 ? 's' : ''}` : ''}`,
    castingTitle: 'Le casting de',
    /** RG-GST-05, sur l'image elle-même : elle circule sans la page qui l'explique. */
    castingWish: 'Des souhaits de fans, pas une annonce de programmation.',
    castingCount: (n: number) => `Mon casting · ${n} artiste${n > 1 ? 's' : ''}`,
    castingCta: 'Et toi, qui veux-tu voir sur scène ?',
  },

  /** Cartes d'un vote (ADR-015) : personnelle (mon choix) et collective (résultats). */
  voteCard: {
    myChoice: 'Mon choix',
    myEntrance: "Ma chanson d'entrée",
    myChoices: 'Mes choix',
    /** DEF-27 : au-dessus du pseudo, sur la carte personnelle. */
    choicesOf: 'Les choix de',
    nicknameLabel: 'Ton pseudo sur la carte (facultatif)',
    nicknamePlaceholder: 'Entre ton pseudo Ultra',
    nicknameHelp:
      "Il reste sur ton téléphone : il n'est ni envoyé ni enregistré, il apparaît seulement sur ta carte.",
    generate: 'METTRE MON PSEUDO SUR LA CARTE',
    regenerate: 'METTRE À JOUR MA CARTE',
    previewAlt: (choices: readonly string[]) => `Aperçu de ta carte : ${choices.join(', ')}`,
    /** DEF-18, sur la carte collective d'une question à plusieurs réponses. */
    multiple: 'plusieurs réponses par participation',
    versus: (other: string) => `contre ${other}`,
    /** Cartes personnelles des défis (DEF-33, DEF-34). */
    vs: 'VS',
    choiceOf: 'Le choix de',
    among: (n: number) => `parmi ${n} propositions`,
    period: (from: string, to: string) => (from === to ? `le ${from}` : `du ${from} au ${to}`),
    ctaWho: 'Et toi, tu choisis qui ?',
    ctaWhat: 'Et toi, tu choisis quoi ?',
    othersWere: 'les autres :',
    resultsKicker: 'Les résultats des Ultras',
    participationsLabel: (n: number) => (n > 1 ? 'participations' : 'participation'),
    results: 'Résultats du vote',
    participations: (count: string, n: number) =>
      `${count} ${n > 1 ? 'participations' : 'participation'}`,
    computedAt: (date: string, time: string) => `Mis à jour le ${date} à ${time}`,
    others: (n: number) => `+ ${n} ${n > 1 ? 'autres' : 'autre'}`,
    voteToo: 'Vote aussi :',
    seeResults: 'Tous les résultats :',
    /** RG-GST-05, sur l'image elle-même. */
    duelWish: 'Un vote de fans : des souhaits, pas une annonce de programmation.',
    entranceWish: 'Un vote de fans, pas une annonce de programmation.',
    note: 'Chaque vote compte une participation, pas une personne.',
    image: 'Carte',
    story: 'Story',
    imageLabel: 'Télécharger la carte de mon vote',
    storyLabel: 'Télécharger la carte de mon vote au format story',
    resultsImageLabel: 'Télécharger la carte des résultats',
    resultsStoryLabel: 'Télécharger les résultats au format story',
    square: 'Carré',
    squareLabel: 'Télécharger la carte de mon vote au format carré',
    resultsSquareLabel: 'Télécharger les résultats au format carré',
    linkLabel: 'Copier le lien du vote',
    shareTitle: (title: string) => `Vote : ${title}`,
    shareText: (choices: readonly string[], title: string, url: string) =>
      `J'ai voté « ${choices.join(' », « ')} » pour ${title}. Vote aussi : ${url}`,
    resultsText: (title: string, url: string) => `Résultats du vote ${title} : ${url}`,
    fileName: (id: number) => `mon-vote-defi-${id}.png`,
    storyFileName: (id: number) => `mon-vote-defi-${id}-story.png`,
    resultsFileName: (id: number) => `resultats-defi-${id}.png`,
    resultsStoryFileName: (id: number) => `resultats-defi-${id}-story.png`,
    squareFileName: (id: number) => `mon-vote-defi-${id}-carre.png`,
    resultsSquareFileName: (id: number) => `resultats-defi-${id}-carre.png`,
    shareHeading: 'Partage ton vote',
    resultsShareHeading: 'Partage les résultats',
  },

  /** RG-PSE-02, 03 et 07 : clés renvoyées par shared/nickname.ts et par le Worker. */
  nickname: {
    required: 'Choisis un pseudo pour signer ta set-list.',
    too_short: 'Ton pseudo doit faire au moins 2 caractères.',
    too_long: 'Ton pseudo doit faire 24 caractères au plus.',
    charset: "Utilise seulement des lettres, des chiffres, des espaces et _ - . '",
    no_alnum: 'Ton pseudo doit contenir au moins une lettre ou un chiffre.',
    phone: 'Ne mets pas de numéro de téléphone dans ton pseudo : il sera public.',
    link: 'Les liens ne sont pas acceptés dans le pseudo.',
    email: "Ne mets pas d'adresse e-mail dans ton pseudo : il sera public.",
  },

  pages: {
    tracks: 'CHOISIS TES TITRES',
    guests: 'Les guests que je veux voir sur scène',
    recap: 'Signe ta set-list',
    confirmation: 'Ta set-list est déposée',
    publicPlaylist: 'La set-list partagée',
    results: 'La tribune',
    legal: 'Mentions légales',
    privacy: 'Notice de confidentialité',
    terms: 'Conditions de participation',
  },
} as const
