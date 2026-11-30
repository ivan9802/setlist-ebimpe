# Architecture cible de production

Rapport principal : [REPORT.md](REPORT.md). Écarts : [GAP_ANALYSIS.md](GAP_ANALYSIS.md).

## 1. Principe directeur

L'architecture du dépôt est déjà la bonne. La cible ne demande **aucune migration de plateforme, aucun VPS, aucun nouveau service applicatif**. Elle se résume à trois choses :

1. rendre **opérationnel et vérifié** ce qui est déjà écrit (secrets, réglages Auth, Sentry, smoke test, rollback) ;
2. combler les trous de **continuité** (sauvegarde, restauration, surveillance externe, alertes) ;
3. ajouter une **limitation de débit** sur les deux écritures publiques (`/api/submit` et `increment_share`).

Ce qui ne change pas : un seul Worker par environnement, PostgREST en RPC (pas de connexion PostgreSQL directe, donc pas de pooling à gérer côté application), pas de Realtime, pas d'Edge Functions. Le sondage de 60 s des statistiques suffit au besoin (ADR-004).

## 2. Diagramme cible

```mermaid
flowchart LR
  subgraph Navigateur
    SPA["SPA publique"]
    ADM["Admin (TOTP)"]
  end
  subgraph CF["Cloudflare"]
    DNS["DNS + CDN<br/>(domaine propre : optionnel)"]
    SA["Static Assets<br/>CSP · HSTS · cache immuable"]
    W["Worker hute<br/>+ limite de débit /api/submit"]
    TS["Turnstile (widget prod)"]
    WL["Workers Logs"]
  end
  subgraph SB["Supabase hute-prod (Free)"]
    PR["PostgREST + RLS"]
    PG[("PostgreSQL<br/>dump chiffré toutes les 6 h")]
    AU["Auth : inscriptions fermées,<br/>TOTP, mot de passe ≥ 12"]
    ST["Storage catalogue"]
  end
  subgraph OBS["Surveillance"]
    SEN["Sentry (front)"]
    UR["UptimeRobot : /, /api/health,<br/>mot-clé get_stats"]
    AL["Alertes e-mail / téléphone"]
  end
  GH["GitHub Actions<br/>CI · staging · prod (approbation)<br/>· dump chiffré quotidien"]

  SPA --> DNS --> SA
  SPA -->|POST| W --> TS
  W --> PR --> PG
  SPA -->|RPC publiques| PR
  ADM --> AU
  ADM --> PR
  W --> WL
  SPA -.-> SEN
  UR --> W
  UR --> SA
  UR --> PR
  SEN --> AL
  UR --> AL
  GH --> W
  GH --> PG
```

## 3. Composants cibles et justification

| Domaine | Cible | Pourquoi pour HUTE |
|---|---|---|
| Base | Supabase **Free** pour `hute-prod` et `hute-staging`, dans l'organisation actuelle (décision du 30/11 : budget nul, durée de vie de moins d'un mois) | Volumes de HUTE très en dessous des quotas : 1 à 2 MAU (seul l'admin se connecte), moins de 100 Mo de base, quelques Mo de fichiers. Les manques du Free sont compensés : pas de sauvegarde gérée → T-05 ; 5 Go de trafic sortant → images hors Supabase (T-26) et suivi quotidien (T-12) ; processeur partagé → test de charge (T-07). Pro (25 $) reste la première dépense à faire si un budget apparaît |
| Images du catalogue | Fichiers dans `public/images/`, servis par Cloudflare Static Assets (gratuits, sans quota), ou monogrammes sans image | Une première visite avec images servies par Supabase Storage coûterait 1 à 3 Mo de trafic sortant : quelques milliers de visiteurs suffiraient à épuiser les 5 Go du Free. La CSP autorise déjà `'self'` |
| Pooling | Aucun changement | Aucune connexion directe dans le code : le Worker et le front passent par PostgREST |
| Auth | Inscriptions et connexion anonyme fermées, TOTP activé, mot de passe ≥ 12, URL de site = URL de production, un seul compte admin enrôlé le jour de sa création | Revue de sécurité §4.1 à 4.6 |
| Worker | Worker Free, avec une limite de débit sur `/api/submit` | 100 000 requêtes par jour : seules les soumissions et `/t/*` comptent (le statique est gratuit). CPU faible (attentes réseau non comptées) |
| Limitation de débit | Binding Rate Limiting du Worker si disponible sur l'offre et sur `*.workers.dev` (à vérifier), sinon règle WAF une fois un domaine relié. Pour `increment_share` : plafond en base ou passage par le Worker | Aucun mécanisme aujourd'hui ; Turnstile protège le dépôt mais pas `increment_share` |
| Domaine | Optionnel. Un domaine relié à une zone Cloudflare débloque les règles WAF et de limitation, une URL mémorisable et un vrai cache CDN | `caches.default` est sans effet sur `*.workers.dev` : le cache de `/t/:code` ne fonctionne pas aujourd'hui |
| Surveillance | Sentry (DSN posé en staging et prod, alerte sur nouvelle erreur), UptimeRobot (3 sondes, toutes les 5 min, alerte), Workers Logs | Prévu par l'architecture §11.4, absent en pratique |
| Sauvegarde | Workflow GitHub planifié toutes les 6 h pendant la campagne : dump des données, chiffré GPG (le dépôt est public), conservé 30 jours comme artefact ; export CSV quotidien depuis l'admin en second filet ; restauration testée une fois sur la préproduction | Sans restauration testée, la sauvegarde n'existe pas (CA-NF-09) |
| CI/CD | Inchangé, plus : restriction de branche sur l'environnement `staging`, tag de version à chaque release | Les secrets de préproduction sont aujourd'hui utilisables depuis n'importe quelle branche du dépôt |

## 4. Sécurité cible

- RLS et droits : déjà en place et figés par le test 080 ; à rejouer une fois à la main sur chaque environnement déployé (revue §4.10).
- Secrets : `SUPABASE_SECRET_KEY` et `TURNSTILE_SECRET_KEY` posés comme secrets du Worker, jamais en variable ; jetons GitHub limités (Cloudflare : Workers Scripts Edit).
- MFA sur les comptes humains GitHub, Cloudflare, Supabase, Sentry, UptimeRobot (architecture §11.6).
- En-têtes : déjà conformes (CSP sans `unsafe-inline`, HSTS, nosniff, frame-ancestors, Referrer-Policy, Permissions-Policy).

## 5. Performance cible

Mesurée et non supposée : 20 soumissions/s et 300 lectures/s pendant 10 min sans erreur 5xx, p95 < 1,5 s (écriture) et < 0,8 s (lecture), mesurées par k6 en préproduction ; Lighthouse mobile refait sur données réelles (LCP < 2,5 s).
