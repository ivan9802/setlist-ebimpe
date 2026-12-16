// Textes des pages légales (maquettes 14, 15 et 16 ; RG-JUR-01 à 05 ; cadrage §9.3), à part de
// messages.fr.ts : ils ne sont chargés qu'avec les pages légales, pas au premier affichage.
// Les éléments que seul le porteur peut fournir sont marqués `todo` et affichés en ambre.

/** Réalisation de la plateforme et contact, publiés à la demande du porteur (06/12/2026). */
const TEAM = "la team Akatsouki_47, étudiants de l'ESATIC"
const EMAIL = 'ivan.coulibaly98@gmail.com'
const WHATSAPP = '+225 07 02 55 47 54'
const email = { href: `mailto:${EMAIL}`, text: EMAIL }
const whatsapp = { href: 'https://wa.me/2250702554754', text: WHATSAPP }

/** Paragraphe commun aux trois pages : qui a réalisé la plateforme, et comment nous joindre. */
const madeBy = [
  `Cette plateforme a été réalisée par ${TEAM} (École supérieure africaine des technologies de l'information et de la communication, Abidjan).`,
] as const
const openForProjects = [
  'Nous sommes ouverts à toute réalisation de projet : écris-nous à ',
  email,
  ' ou sur WhatsApp au ',
  whatsapp,
  '.',
] as const

export const legal = {
  eyebrow: 'Informations',
  version: (version: string) => `Version ${version} · mise à jour le `,
  updated: '06/12/2026',
  pages: {
    notice: {
      title: 'Mentions légales',
      sections: [
        {
          title: 'Éditeur',
          body: [
            [
              "Team Akatsouki_47, étudiants de l'ESATIC (Abidjan, Côte d'Ivoire). Contact : ",
              email,
              '. Ce site est une initiative indépendante de fans.',
            ],
          ],
        },
        {
          title: 'Directeur de la publication',
          body: [['Ouattara Kalo.']],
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
          // CC BY et CC BY-SA : auteur, licence et lien ; les recadrages restent sous la même licence.
          title: 'Crédits photo',
          body: [
            [
              'Portraits sous licence libre, recadrés et redimensionnés, diffusés sous la même licence : ',
            ],
            [
              'Kodes : photo de VL., ',
              { href: 'https://creativecommons.org/licenses/by/3.0/deed.fr', text: 'CC BY 3.0' },
              ', ',
              {
                href: 'https://commons.wikimedia.org/wiki/File:Kodes_en_2019.png',
                text: 'Wikimedia Commons',
              },
              '.',
            ],
            [
              'Ninho : photo de Fab_Photo_29, ',
              {
                href: 'https://creativecommons.org/licenses/by-sa/2.0/deed.fr',
                text: 'CC BY-SA 2.0',
              },
              ', ',
              {
                href: 'https://commons.wikimedia.org/wiki/File:Festival_des_Vieilles_Charrues_2022_-_Ninho_-_004.jpg',
                text: 'Wikimedia Commons',
              },
              '.',
            ],
            [
              'Suspect 95 : photo d’Aman ADO, ',
              {
                href: 'https://creativecommons.org/licenses/by-sa/4.0/deed.fr',
                text: 'CC BY-SA 4.0',
              },
              ', ',
              {
                href: 'https://commons.wikimedia.org/wiki/File:Suspect_95_-_5.jpg',
                text: 'Wikimedia Commons',
              },
              '.',
            ],
          ],
        },
        {
          title: 'Contact',
          body: [
            [
              'Par e-mail à ',
              email,
              ' ou sur WhatsApp au ',
              whatsapp,
              ". Pour demander le retrait d'une set-list, indique son code (10 caractères).",
            ],
          ],
        },
        { title: 'Réalisation', body: [madeBy, openForProjects] },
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
            [
              "Pour un casting fait sans set-list : seulement les guests choisis, dans l'ordre, et la date. Ton pseudo n'est pas envoyé : il reste écrit sur ta carte, sur ton téléphone.",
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
              'Pour retirer une set-list, écris à ',
              email,
              ' (voir aussi les ',
              { to: '/mentions-legales', text: 'mentions légales' },
              ') avec son code. Réponse sous 7 jours.',
            ],
          ],
        },
        {
          title: 'Responsable',
          body: [[`Les données sont gérées par ${TEAM}, joignable à `, email, '.']],
        },
        { title: 'Réalisation', body: [madeBy, openForProjects] },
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
              "Ils reflètent les set-lists et les castings déposés ici, pas l'avis de tous les fans. Le classement des guests additionne les deux. Ils n'engagent ni l'artiste ni l'organisation.",
            ],
          ],
        },
        {
          title: 'Retrait',
          body: [
            [
              'Tu peux demander le retrait de ta set-list avec son code, en écrivant à ',
              email,
              '.',
            ],
          ],
        },
        { title: 'Réalisation', body: [madeBy, openForProjects] },
      ],
    },
  },
} as const
