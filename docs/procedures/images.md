# Ajouter une pochette ou un portrait

Pochettes de projets et de titres, portraits de guests (UC-14). Le parcours fan affiche la pochette du titre, ou à défaut celle de son projet ; sans image, il affiche un monogramme.

> **Accord obligatoire.** Un visuel n'est publié qu'avec l'accord de son ayant droit (équipe de l'artiste, photographe, guest) : cadrage D-3, RG-PAR-04, risque RF-8. Garder la trace de l'accord (message ou e-mail) et la citer dans la PR.

## Où vont les images

Dans le **dépôt**, sous `public/images/`, servies par Cloudflare avec le site (audit de production, T-26). **Pas dans Supabase** : avec l'offre gratuite, le trafic sortant de Supabase est limité à 5 Go, et chaque affichage d'une pochette le consommerait. Le seau Storage `catalogue` reste vide.

Une adresse copiée depuis un autre site (Google, Spotify, Instagram…) ne fonctionne pas : la politique de sécurité du site (CSP, `img-src`) bloque les images venues d'ailleurs.

## Préparer l'image

- **WebP**, **100 Ko au plus** (PNG ou JPEG acceptés au même poids). `npm run check:budgets` refuse toute image plus lourde ou d'un autre format.
- Pochette : carré de **600 × 600** pixels. Portrait de guest : carré de **400 × 400**.
- Nom de fichier en minuscules, sans espace ni accent : `omega.webp`, `la-fouine.webp`.

## Ajouter

1. Sur `feature/backend` ou `feature/frontend`, déposer le fichier dans `public/images/projets/`, `public/images/titres/` ou `public/images/guests/`.
2. PR vers `develop` comme d'habitude. Après fusion, le déploiement publie l'image sur la préproduction ; la release la publie en production.
3. Écran admin → **Catalogue** (projet ou titre) ou **Guests** → **Modifier** → dans **Pochette** ou **Portrait**, saisir le **chemin** : `/images/projets/omega.webp` → **Enregistrer**. Le même chemin vaut en préproduction et en production.

Pour beaucoup de pochettes à la fois : remplir la colonne `pochette_url` du CSV avec ces chemins et le réimporter. Les titres déjà présents sont mis à jour, rien n'est recréé.

Règle acceptée par la base, l'import et l'écran admin (`shared/image-url.ts`) : un chemin `/images/…` en `.webp`, `.png`, `.jpg` ou `.jpeg`, sans `..`, ou une adresse `https://…`.

## Rapatrier des pochettes hébergées ailleurs

Cas du 02/12 : le catalogue de production pointait vers le Storage de la **préproduction**. La CSP de chaque environnement n'autorise que son propre projet Supabase : les images s'affichaient cassées. Pour les ramener dans le dépôt :

1. **Production → SQL Editor** : la requête suivante renvoie un script de navigateur qui contient toutes les adresses `https://` du catalogue. Copier la cellule entière.
   ```sql
   select 'const urls = ' || json_agg(u order by u)::text || ';' || $js$
   const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove() };
   const ext = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' };
   for (const [i, u] of urls.entries()) {
     const blob = await (await fetch(u)).blob();
     save(blob, `pochette-${String(i + 1).padStart(3, '0')}.${ext[blob.type] ?? 'bin'}`);
     await new Promise((r) => setTimeout(r, 400));
   }
   save(new Blob([JSON.stringify(urls)], { type: 'application/json' }), 'pochettes.json');
   console.log('Terminé :', urls.length, 'pochettes');
   $js$ as script
   from (select distinct cover_url as u from public.tracks where cover_url like 'https://%'
         union select cover_url from public.projects where cover_url like 'https://%') s;
   ```
2. Ouvrir le site **de l'environnement qui héberge les images** (ici la préproduction, dont la CSP autorise son Storage), F12 → **Console**, coller, Entrée. Accepter les téléchargements multiples. On obtient `pochette-001…` et `pochettes.json`.
3. Placer ces fichiers dans un dossier, puis `npm run images:import -- <dossier>` : les `.webp` (100 Ko au plus ; 600 × 600, portraits de guests 400 × 400) sont écrits dans `public/images/projets/`, `titres/` ou `guests/` selon le dossier d'origine, et le SQL (titres, projets et guests) dans `supabase/restauration/pochettes.sql`. Les adresses peuvent aussi venir du catalogue public (`/api/catalog`) de chaque environnement : `coverUrl` des titres et projets, `imageUrl` des guests.
4. PR, puis release. **Ensuite seulement**, exécuter `pochettes.sql` dans le SQL Editor de chaque environnement concerné.

## Retirer une image

Vider le champ dans l'écran admin (effet immédiat), puis supprimer le fichier de `public/images/` par une PR. À faire le jour même si l'ayant droit le demande (procédure `retrait.md`, délai D-3).
