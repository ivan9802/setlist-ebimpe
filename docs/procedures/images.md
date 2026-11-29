# Ajouter une pochette ou un portrait

Pochettes de projets et de titres, portraits de guests (UC-14). Le parcours fan affiche la pochette du titre, ou à défaut celle de son projet ; sans image, il affiche un monogramme.

> **Accord obligatoire.** Un visuel n'est publié qu'avec l'accord de son ayant droit (équipe de l'artiste, photographe, guest) : cadrage D-3, RG-PAR-04, risque RF-8. Garder la trace de l'accord (message ou e-mail).

## Pourquoi héberger l'image chez nous

La politique de sécurité du site (CSP, `img-src`) ne charge les images que depuis le site lui-même et depuis le projet Supabase. Une adresse copiée depuis un autre site (Google, Spotify, Instagram…) est bloquée par le navigateur : l'image ne s'affiche pas.

## Préparer l'image

- Format **WebP** de préférence (JPEG ou PNG acceptés), **500 Ko au plus** (refusé au-delà).
- Pochette : carré de **600 × 600** pixels. Portrait de guest : carré de **400 × 400**.
- Nom de fichier simple, sans espace ni accent : `omega.webp`, `la-fouine.webp`.

## Déposer et relier

1. Tableau de bord Supabase du **bon projet** (préproduction `cbuqrkrrgmjwaclowjky`, production `fqkbrbdgzqptydjsvygo`) → **Storage** → seau **`catalogue`**.
2. Dossier `projets/`, `titres/` ou `guests/` (le créer au besoin) → **Upload file**.
3. Sur le fichier déposé : **Get URL** (ou « Copy URL »). L'adresse commence par `https://<projet>.supabase.co/storage/v1/object/public/catalogue/`.
4. Écran admin → **Catalogue** (projet ou titre) ou **Guests** → **Modifier** → coller l'adresse dans **Pochette** ou **Image** → **Enregistrer**.
5. Recharger le site : l'image apparaît.

Pour beaucoup de pochettes à la fois : remplir la colonne `pochette_url` du CSV et le réimporter. Les titres déjà présents sont mis à jour, rien n'est recréé.

## Retirer une image

Vider le champ dans l'écran admin, puis supprimer le fichier dans **Storage → catalogue**. À faire le jour même si l'ayant droit le demande (procédure `retrait.md`, délai D-3).
