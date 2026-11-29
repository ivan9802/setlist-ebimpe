# Demande de retrait (UC-20)

> **Règles** : RG-JUR-04, D-5 : toute demande accompagnée du code de la set-list est traitée **sous 7 jours**.
> **Aussi** : D-3 : une demande de l'équipe de l'artiste se traite de la même façon, **le jour même**.
> **Testé** : `supabase/tests/060_procedures.test.sql`.

Le site ne collecte que des pseudonymes : on ne peut pas savoir qui a déposé quoi. **Le code de la set-list fait foi** : la personne qui l'a, a eu le lien en main.

## 1. Recevoir la demande

La demande arrive par le contact indiqué dans les mentions légales. Noter : la date de réception, le code fourni (10 caractères, à la fin du lien `/t/XXXXXXXXXX`), et le motif s'il est donné.

Sans code : répondre en demandant le lien de la set-list. Ne rien exclure sur la seule foi d'un pseudo (plusieurs fans peuvent avoir le même).

## 2. Vérifier

```sql
select public_code, nickname, status, created_at
from public.playlists where public_code = 'K7QM2XH9PA';
```

| Résultat | Réponse au demandeur |
|---|---|
| Aucune ligne | Code inconnu : lui demander de vérifier le lien (les codes n'ont ni I, ni L, ni O, ni U) |
| `status = 'excluded'` | Déjà retirée : le lui confirmer |
| `status = 'valid'` | Passer à l'étape 3 |

## 3. Retirer

```sql
select public.admin_set_playlist_status(
  'K7QM2XH9PA', 'excluded', 'author_request', 'Demande reçue le JJ/MM, traitée le JJ/MM'
);
```

Puis faire les vérifications de [`exclusion.md`](exclusion.md) §3 : page publique introuvable, plus comptée, action au journal.

## 4. Répondre

Confirmer au demandeur, sous 7 jours après réception, que la set-list n'est plus visible et ne compte plus dans les résultats. Préciser qu'elle sera **supprimée définitivement** à l'échéance de conservation, 12 mois après l'événement (RG-JUR-05, RG-MOD-04).

Modèle :

> Bonjour, votre set-list (code K7QM2XH9PA) a été retirée le JJ/MM : elle n'est plus visible sur le site et n'est plus comptée dans les résultats. Elle sera supprimée définitivement au plus tard 12 mois après le concert. L'équipe HIMRA ULTRA TRACKLIST EXPERIENCE (initiative indépendante de fans).
