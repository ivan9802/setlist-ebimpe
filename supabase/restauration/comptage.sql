-- Restauration, étape 3 : lignes par table, au format du fichier comptage-*.tsv joint à chaque
-- sauvegarde (table, tabulation, nombre). Les deux listes doivent être identiques.
select format('%s%s%s', t.table_name, chr(9), (xpath('/row/n/text()',
         query_to_xml(format('select count(*) as n from public.%I', t.table_name), false, true, '')))[1]::text)
from information_schema.tables t
where t.table_schema = 'public' and t.table_type = 'BASE TABLE' and t.table_name <> 'admin_users'
order by t.table_name collate "C";
