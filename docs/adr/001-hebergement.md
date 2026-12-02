# ADR-001 : Hébergement sur Cloudflare Workers et Static Assets

| | |
|---|---|
| Statut | Accepté le 26/11/2026 |
| Source | `docs/architecture/architecture-technique.md` |

## Contexte

Budget nul, public sur Android d'entrée de gamme en 4G, pics viraux imprévisibles (story de l'artiste). Il faut servir le statique depuis un CDN, exécuter un peu de code serveur (soumission, balises OG pour le robot WhatsApp) et ne jamais être suspendu pour dépassement de crédits.

## Décision

Le site est un Worker Cloudflare avec Static Assets. Les fichiers statiques sont servis sans exécuter le Worker. Le Worker ne s'exécute que sur `/api/*` et `/t/*` (`run_worker_first`). Mode SPA pour les autres routes.

## Conséquences

- Fichiers statiques gratuits et illimités : un pic de lecture ne consomme pas de quota de fonctions.
- 100 000 requêtes de fonctions par jour en gratuit : seules les soumissions et les pages `/t/*` comptent.
- HTMLRewriter natif pour injecter les balises OG sans rendu serveur.
- Sans domaine payant, l'adresse est en `*.workers.dev` et les règles de limitation de débit du WAF ne sont pas disponibles : Turnstile, les contrôles en base et, depuis le 02/12, les limiteurs de débit du Worker (`[[ratelimits]]`, `worker/rate-limit.ts`) compensent.
- Netlify (crédits épuisables puis suspension) et Vercel Hobby (usage commercial ambigu) sont écartés.
