// Textes de l'espace d'administration (maquettes A1, A1b et A7). Chargés avec le chunk admin seulement.
import type { AuthFailure } from '../../features/admin/auth.ts'
import type { AdminFailure, CampaignState } from '../../features/admin/data.ts'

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

  pages: {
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
