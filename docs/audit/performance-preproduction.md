# Performance avant la mise en production

Date : 15/12/2026. Toutes les valeurs ci-dessous ont été mesurées ; rien n'est estimé.

## Synthèse

- **Le poids respecte le budget avec une large marge.** Le premier chargement mobile pèse entre 185 et 210 Ko transférés, pour un budget de 500 Ko. Le JavaScript initial pèse 101,1 Ko compressés, pour 110 Ko autorisés.
- **La stabilité visuelle est bonne.** Le CLS reste sous 0,011 partout, pour un seuil de 0,1.
- **Le LCP n'atteint pas l'objectif de 2,5 s sur toutes les pages** avec le profil le plus sévère (4G lente et processeur ralenti ×4). Médiane en préproduction : de 2,26 s (composition) à 2,79 s (résultats). L'objectif n'est donc **pas** déclaré atteint pour l'accueil, `/defis` et `/resultats`.
- **Non mesurés :**
  - l'INP, qui demande des interactions scriptées par page ;
  - la tenue en charge : le scénario k6 n'a pas été lancé, il faut l'accord et la mise en place du porteur.

## 1. Méthode

Le test est `tests/e2e/performance.spec.ts` (Playwright, Chromium, profil Pixel 7). Il fixe ces conditions avant chaque mesure :

- cache désactivé ;
- réseau « 4G lente » par CDP : 1,6 Mbit/s en réception, 150 ms de latence ;
- processeur ralenti ×4, comme le profil mobile de Lighthouse ;
- octets mesurés : somme des `encodedDataLength` jusqu'au repos du réseau, plus 500 ms ;
- LCP et CLS : entrées `largest-contentful-paint` et `layout-shift` en tampon (*buffered*).

Le test **échoue au-delà de 500 Ko**. Le LCP et le CLS sont seulement relevés, car ils varient selon la machine.

Pour reproduire la mesure :

```bash
# Build local de cette branche (données de démonstration)
npm run build:mock && ~/.local/bin/hute-e2e tests/e2e/performance.spec.ts --repeat-each=3
# Préproduction (lecture seule : requêtes GET)
BASE_URL=https://hute-staging.concert-ebimpe.workers.dev ~/.local/bin/hute-e2e tests/e2e/performance.spec.ts --repeat-each=3
```

Chaque page a été mesurée trois fois par cible. Le tableau donne la médiane, avec le minimum et le maximum entre parenthèses.

## 2. Résultats

### Préproduction (`hute-staging`, commit `f87a7ef` de `develop`)

| Page | Transféré | LCP | CLS |
|---|---|---|---|
| `/` | 187 Ko (185–196) | **2 556 ms** (2 472–2 804) | 0,000 |
| `/composer/morceaux` | 201 Ko (201–201) | 2 256 ms (2 212–2 452) | 0,003 |
| `/defis` | 208 Ko (190–209) | **2 664 ms** (2 480–3 028) | 0,000 (jusqu'à 0,011) |
| `/resultats` | 200 Ko (199–200) | **2 792 ms** (2 584–2 976) | 0,000 |

### Build local de `feat/audit-preproduction` (serveur local, réseau simulé)

| Page | Transféré | LCP | CLS |
|---|---|---|---|
| `/` | 187 Ko | 2 244 ms (2 144–2 276) | 0,000 |
| `/composer/morceaux` | 197 Ko | 2 224 ms (2 104–2 640) | 0,003 |
| `/defis` | 205 Ko | 2 488 ms (2 468–2 524) | 0,000 |
| `/resultats` | 197 Ko | **2 732 ms** (2 496–3 764) | 0,000 |

Les modules chargés à la demande (`npm run check:budgets`, CI du 15/12) :

| Module | Compressé | Budget |
|---|---|---|
| Premier chargement (JS) | 101,1 Ko | 110 Ko |
| Confirmation | 2,4 Ko | 15 Ko |
| Défis | 3,1 Ko | 15 Ko |
| Vote | 4,0 Ko | 10 Ko |

Les écarts entre les deux cibles s'expliquent surtout par le réseau réel de la préproduction : distance au point de présence Cloudflare, puis lecture de Supabase.

## 3. Ce qui reste à faire

1. **Identifier l'élément LCP** de `/`, `/defis` et `/resultats` (Chrome DevTools › Performance, même profil), puis décider : préchargement de la police d'affichage, rendu du titre avant les données, ou affichage des résultats en cache. Ce travail n'est pas fait dans cette mission.
2. **Mesurer l'INP** sur les deux parcours clés, l'ajout d'un titre et la validation d'un vote.
3. **Lancer le scénario k6 contre la préproduction seulement**, avec l'accord du porteur. Ce n'est pas fait, aucun chiffre de charge n'est donc disponible.
4. Refaire ces mesures sur un vrai téléphone Android d'entrée de gamme en 4G. L'émulation ne remplace pas l'appareil.
