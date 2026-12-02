// Une ligne JSON par requête (architecture §5.1.1, ADR-005) : ni IP, ni pseudo, ni corps de
// requête. Lue dans Workers Logs (observability.enabled).

export type LogEntry = {
  requestId: string
  method: string
  route: string
  status: number
  durationMs: number
  /** Code d'erreur applicatif, si la requête a échoué. */
  code?: string
  /** Pour une soumission : nouvelle participation ou répétition idempotente. */
  created?: boolean
  /** Cause technique (jamais une donnée du fan) : « siteverify_timeout », « db_status_500 »… */
  cause?: string
  /** Pour une lecture publique : relue en base (miss) ou copie précédente servie (stale). */
  cache?: 'miss' | 'stale'
}

export function logRequest(entry: LogEntry): void {
  const line = JSON.stringify({ level: entry.status >= 500 ? 'error' : 'info', ...entry })
  if (entry.status >= 500) console.error(line)
  else console.log(line)
}
