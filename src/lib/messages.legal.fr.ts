// Textes des pages légales (maquettes 14, 15 et 16 ; RG-JUR-01 à 05 ; cadrage §9.3), à part de
// messages.fr.ts : ils ne sont chargés qu'avec les pages légales, pas au premier affichage.
// Les éléments que seul le porteur peut fournir sont marqués `todo` et affichés en ambre.
export const legal = {
  eyebrow: 'Informations',
  version: (version: string) => `Version ${version} · mise à jour le `,
  updatedTodo: 'JJ/MM/2026',
  pages: {
    notice: {
      title: 'Mentions légales',
      sections: [
        {
          title: 'Éditeur',
          body: [
            [
              {
                todo: "[À fournir : nom de la personne ou de l'association, statut, adresse de contact.]",
              },
              ' Ce site est une initiative indépendante de fans.',
            ],
          ],
        },
        {
          title: 'Directeur de la publication',
          body: [[{ todo: '[À fournir : nom et prénom.]' }]],
        },
        {
          title: 'Hébergement',
          body: [
            [
              'Interface et fonctions : Cloudflare, Inc. ',
              { todo: '[À fournir : adresse complète, reprise du site officiel de Cloudflare.]' },
            ],
            [
              'Base de données : Supabase, Inc. ',
              { todo: '[À fournir : adresse complète, reprise du site officiel de Supabase.]' },
            ],
          ],
        },
        {
          title: 'Marques et contenus',
          body: [
            [
              "Le nom HIMRA, les titres des morceaux et les noms des artistes cités appartiennent à leurs ayants droit. Ce site n'a aucun lien officiel avec l'artiste, son label ou l'organisation du concert. Aucun visuel officiel n'est utilisé sans autorisation.",
            ],
          ],
        },
        {
          title: 'Contact',
          body: [
            [
              { todo: '[À fournir : adresse e-mail de contact du porteur.]' },
              " Pour demander le retrait d'une set-list, indique son code (10 caractères).",
            ],
          ],
        },
      ],
    },
    privacy: {
      title: 'Confidentialité',
      sections: [
        {
          title: 'Ce que nous enregistrons',
          body: [
            [
              "Ton pseudo, que tu choisis et qui est public sur ta carte, tes titres dans l'ordre, tes guests, la date de dépôt et une durée de composition arrondie et anonyme.",
            ],
          ],
        },
        {
          title: 'Ce que nous ne demandons pas',
          body: [
            [
              "Pas d'e-mail, pas de téléphone, pas de localisation, pas de compte. Nous ne stockons pas ton adresse IP.",
            ],
          ],
        },
        {
          title: 'Pourquoi',
          body: [
            ['Compter les préférences des fans, afficher les classements et ta carte de partage.'],
          ],
        },
        {
          title: 'Prestataires techniques',
          body: [
            [
              "Cloudflare (hébergement, vérification anti-robot, mesure d'audience sans cookie), Supabase (base de données) et Sentry (erreurs techniques, sans donnée personnelle). Ils traitent des données de connexion de façon temporaire pour faire fonctionner le service.",
            ],
          ],
        },
        {
          title: 'Cookies',
          body: [
            [
              'Aucun cookie publicitaire ni de suivi. Ta set-list en cours, et le code de celles que tu as déposées (pour les retrouver), sont gardés sur ton appareil uniquement.',
            ],
          ],
        },
        {
          title: 'Durée',
          body: [
            [
              'Les set-lists sont supprimées 12 mois après le concert. Seuls les classements globaux sont conservés.',
            ],
          ],
        },
        {
          title: 'Tes droits',
          body: [
            [
              'Pour retirer une set-list, écris au contact des ',
              { to: '/mentions-legales', text: 'mentions légales' },
              ' avec son code. Réponse sous 7 jours.',
            ],
          ],
        },
      ],
    },
    terms: {
      title: 'Conditions',
      sections: [
        {
          title: 'Initiative de fans',
          body: [
            [
              "Ce site n'est pas un service officiel de HIMRA ni de l'organisation du concert. Les guests proposés sont des souhaits de fans, pas des invités annoncés.",
            ],
          ],
        },
        {
          title: 'Participer',
          body: [
            [
              'Gratuit et sans compte. Tu peux déposer plusieurs set-lists tant que la campagne est ouverte. Une set-list déposée ne se modifie pas.',
            ],
          ],
        },
        {
          title: 'Ton pseudo',
          body: [
            [
              "Il est public. Pas d'insulte, pas de propos haineux, pas d'usurpation (« officiel », « admin »…), pas de numéro ni de lien. Les set-lists qui ne respectent pas ces règles peuvent être retirées.",
            ],
          ],
        },
        {
          title: 'Les classements',
          body: [
            [
              "Ils reflètent les set-lists déposées ici, pas l'avis de tous les fans. Ils n'engagent ni l'artiste ni l'organisation.",
            ],
          ],
        },
        {
          title: 'Retrait',
          body: [['Tu peux demander le retrait de ta set-list avec son code.']],
        },
      ],
    },
  },
} as const
