# Exclusion et rétablissement d'une set-list (UC-16)

> **Règles** : RG-MOD-01 à 04, CA-17.
> **Où** : interface d'administration, écran *Set-lists*. En secours (et du 17 au 22/12, D-6) : Supabase → **SQL Editor**, en suivant les règles d'or de [`admin-console-sql.md`](admin-console-sql.md).
> **Testé** : `supabase/tests/060_procedures.test.sql`.

Une exclusion ne supprime rien : la set-list sort des statistiques (recalcul complet immédiat), sa page publique affiche « Tracklist introuvable », et elle peut être rétablie. Tout est inscrit au journal.

## Motifs (obligatoires pour exclure)

| Motif | Valeur SQL | Quand |
|---|---|---|
| Pseudo injurieux | `insulting` | Pseudo grossier, haineux, discriminant, passé entre les mailles des termes interdits |
| Usurpation | `impersonation` | Se fait passer pour l'artiste, son équipe ou un média |
| Soumission automatisée | `automated` | Rafale de set-lists identiques ou robotisées |
| Demande de l'auteur | `author_request` | Demande de retrait (voir [`retrait.md`](retrait.md)) |
| Autre | `other` | Tout autre cas : commentaire obligatoire en pratique |

## 1. Trouver la set-list

Par son code (les 10 caractères à la fin du lien `/t/XXXXXXXXXX`) ou par pseudo :

```sql
-- Vérifier : par code
select public_code, nickname, status, excluded_reason, created_at
from public.playlists where public_code = 'K7QM2XH9PA';

-- Vérifier : par pseudo (partie du pseudo)
select public_code, nickname, status, created_at
from public.playlists where nickname ilike '%pseudo%'
order by created_at desc limit 50;
```

Pour un pseudo à problème déposé plusieurs fois, la recherche par pseudo liste toutes ses set-lists : les exclure une par une.

## 2. Exclure

```sql
-- Agir : remplacer le code, le motif et le commentaire (facultatif)
select public.admin_set_playlist_status('K7QM2XH9PA', 'excluded', 'insulting', 'Pseudo injurieux signalé par un fan');
```

Réponse attendue : `{"code": "K7QM2XH9PA", "status": "excluded"}`.

Erreurs possibles :

| Erreur | Cause | Que faire |
|---|---|---|
| `HUTE_REASON_INVALID` | Motif absent ou mal écrit | Reprendre une valeur du tableau ci-dessus |
| `HUTE_NOT_FOUND` | Code inconnu | Vérifier le code (pas de I, L, O ni U) |

## 3. Vérifier

```sql
-- La set-list est exclue et ne compte plus
select public_code, status, excluded_reason, excluded_comment, excluded_at, counted
from public.playlists where public_code = 'K7QM2XH9PA';

-- Sa page publique est introuvable (null attendu)
select public.get_public_playlist('K7QM2XH9PA');

-- L'action est au journal
select created_at, action, details from public.admin_actions
where target_id = 'K7QM2XH9PA' order by id desc;
```

Côté site : ouvrir `/t/K7QM2XH9PA` doit afficher « Tracklist introuvable ». Les résultats publics sont à jour dès l'exclusion ; un navigateur déjà ouvert les reçoit au plus tard 60 s après.

## 4. Rétablir (annuler une exclusion)

```sql
select public.admin_set_playlist_status('K7QM2XH9PA', 'valid');
```

La set-list revient dans les statistiques (recalcul complet) et sa page publique réapparaît. Le rétablissement est lui aussi journalisé.
