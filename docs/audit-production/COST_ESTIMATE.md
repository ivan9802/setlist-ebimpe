# Budget prévisionnel

Rapport principal : [REPORT.md](REPORT.md).

**Avertissement.** Les tarifs ci-dessous sont des **valeurs de référence connues à la date de l'audit, non vérifiées en temps réel** sur les sites des fournisseurs. Les quotas des offres gratuites changent souvent (risque RT-9 du cadrage). À revérifier sur les pages de tarifs le jour de la souscription.

**Taux indicatif : 1 USD = 600 F CFA** (le F CFA est arrimé à l'euro, 1 EUR = 655,957 F CFA ; le taux USD varie). Montants arrondis.

## 0. Décision du 30/11 : 0 $

Le porteur n'a pas de budget, et le projet vivra moins d'un mois (concert le 26/12). **Le scénario minimal (§2.1) est retenu**, ce qui ajoute trois tâches obligatoires :

| Manque de l'offre gratuite | Compensation | Tâche |
|---|---|---|
| Aucune sauvegarde gérée par Supabase | Dump chiffré toutes les 6 h par GitHub Actions, export CSV quotidien, restauration testée | T-05 |
| 5 Go de trafic sortant par mois | Images servies par Cloudflare Static Assets (gratuit, sans quota), jamais par Supabase Storage | T-26 |
| Aucune marge sur les quotas | Contrôle quotidien des pages Usage ; seuil d'alerte à 60 % | T-12 |

Les tarifs de Supabase Pro ont été confirmés par le porteur le 30/11, depuis la page de l'offre : 100 000 MAU, 8 Go de disque, 250 Go de sortie, 250 Go de sortie en cache, 100 Go de stockage, sauvegardes conservées 7 jours. Ceux de l'offre Free aussi : 50 000 MAU, 500 Mo de base, processeur partagé avec 500 Mo de RAM, 5 Go de sortie, 5 Go de sortie en cache, 1 Go de stockage. Ils correspondent aux valeurs de référence ci-dessous.

**Réserve de 10 $, si elle existe :** ne pas la dépenser d'avance. Le seul usage utile serait de passer Workers en offre payante (5 $) si le quota de 100 000 requêtes par jour était atteint. Un domaine (environ 10 $ par an) n'est pas justifié pour moins d'un mois.

## 1. Ce qui consomme chez HUTE

| Poste | Source dans le code | Ordre de grandeur pendant la campagne |
|---|---|---|
| Requêtes Worker | `/api/submit` et `/t/:code` seulement ; le statique ne compte pas (`run_worker_first`) | Une participation ≈ 1 requête ; chaque aperçu WhatsApp ≈ 1 requête. Le test de charge de 10 min en consomme ~18 000 |
| CPU Worker | Zod + deux `fetch` ; l'attente réseau n'est pas comptée | Faible, sous la limite Free (à confirmer pendant T-07) |
| Trafic sortant Supabase | `get_catalog` (chaque visite), `get_stats` (toutes les 60 s, onglet visible), `get_public_playlist` | **Le poste à risque** : il croît avec le nombre de visiteurs et la durée de leur visite, pas avec les participations |
| Taille de la base | Une ligne par participation, tableaux d'identifiants | Très faible (quelques Mo pour 100 000 participations) |
| Storage | Images du catalogue, 500 Ko max chacune, servies par Supabase | Inclus dans le trafic sortant |
| E-mails | Supabase Auth, compte admin seulement | Négligeable |

## 2. Scénarios

### 2.1. Minimal : tout gratuit

| Service | Offre | USD/mois | F CFA/mois | Quotas de référence | Limites et risques |
|---|---|---|---|---|---|
| Supabase (prod + staging) | Free × 2 | 0 | 0 | 500 Mo de base, 5 Go de trafic sortant / mois, 1 Go de stockage | **Pas de sauvegarde exploitable**, pause après une semaine d'inactivité, 5 Go de sortie peuvent être atteints pendant un pic |
| Cloudflare Workers + DNS/CDN + Turnstile | Free | 0 | 0 | 100 000 requêtes / jour, statique illimité | Au-delà du quota, `/api/*` et `/t/*` échouent jusqu'au lendemain |
| GitHub | Free, dépôt public | 0 | 0 | Actions sans limite de minutes pour un dépôt public | — |
| Sentry | Developer (gratuit) | 0 | 0 | ~5 000 erreurs / mois | Une boucle d'erreurs peut épuiser le quota |
| UptimeRobot | Free | 0 | 0 | Sondes toutes les 5 min | Pas d'alerte SMS |
| **Total** | | **0** | **0** | | **Retenu le 30/11**, à condition de faire T-05, T-12 et T-26. La pause après 7 jours d'inactivité est sans objet pendant la campagne |

### 2.2. Production recommandée

| Service | Offre | USD/mois | F CFA/mois | Ce que ça apporte |
|---|---|---|---|---|
| Supabase `hute-prod` | **Pro**, compute Micro (couvert par le crédit compute inclus) | 25 | 15 000 | Sauvegardes quotidiennes conservées 7 jours, pas de pause, 8 Go de base, 250 Go de trafic sortant, 100 Go de stockage, plafond de dépense activable |
| Supabase `hute-staging` | Free, **dans une organisation séparée** | 0 | 0 | L'offre s'applique par organisation : un second projet dans l'organisation Pro ajouterait un compute facturé (à vérifier) |
| Cloudflare, GitHub, Sentry, UptimeRobot | Free | 0 | 0 | Suffisants au volume attendu, sous réserve du test de charge |
| Domaine | Optionnel | — | — | Voir §2.4 |
| **Total** | | **25 / mois** | **15 000 / mois** | |

Durée réaliste : décembre et janvier (campagne puis export et archivage), soit **50 USD ≈ 30 000 F CFA**, puis retour au gratuit ou suppression (T-23). Si le projet est gardé un an : **300 USD ≈ 180 000 F CFA / an**.

### 2.3. Renforcé

| Service | Offre | USD/mois | F CFA/mois | Quand le justifier |
|---|---|---|---|---|
| Supabase `hute-prod` | Pro, Micro | 25 | 15 000 | — |
| Cloudflare Workers | Paid | 5 | 3 000 | Si le test de charge ou le suivi des quotas montre qu'on approche 100 000 requêtes / jour ; 10 millions de requêtes / mois incluses |
| Domaine | .com via Cloudflare Registrar | ~1 (≈ 10–12 USD / an) | ~600 | Si le porteur veut une URL mémorisable et les règles WAF |
| **Total** | | **~31 / mois** | **~18 600 / mois** | |

Non recommandés, faute de besoin mesurable : compute Supabase au-dessus de Micro (sauf si T-07 le démontre), PITR (add-on coûteux, la sauvegarde quotidienne plus le dump hors Supabase suffisent pour une campagne), Sentry payant, UptimeRobot payant, VPS.

### 2.4. Domaine

À estimer séparément selon l'extension. Un `.com` coûte autour de 10–12 USD / an (6 000 à 7 200 F CFA). Un `.ci` est en général plus cher et passe par un registraire ivoirien : prix NON VÉRIFIÉ. Le domaine n'est pas nécessaire au lancement (`*.workers.dev` fonctionne) mais il débloque le WAF, la limitation de débit par règle et un cache CDN effectif.

## 3. Risques de dépassement

| Poste | Déclencheur | Parade |
|---|---|---|
| Trafic sortant Supabase | Un post viral : beaucoup de visiteurs qui gardent l'onglet ouvert (sondage `get_stats`) | Pro (250 Go) ; plafond de dépense ; si besoin, passer `get_stats` par le Worker avec cache (nécessite un domaine pour que le cache fonctionne) |
| Requêtes Worker | Robot sur `/api/submit`, partage massif de `/t/:code` | Limitation de débit (T-11) ; passage à Workers Paid en 5 minutes si nécessaire |
| Quota Sentry | Erreur en boucle sur un navigateur | Filtre et échantillonnage dans `beforeSend` |
| Compute Supabase | Pic d'écritures au-delà de ce que Micro tient | Décision fondée sur T-07 ; changement de compute possible pendant la campagne (court redémarrage) |
| Oubli après la campagne | Pro facturé sans usage | T-23 : date de fin inscrite dans la roadmap |
