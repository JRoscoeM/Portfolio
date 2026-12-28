
set -euo pipefail

CONN="${1:-${DATABASE_URL:-}}"
if [[ -z "$CONN" ]]; then
  echo "error: no connection string. Set DATABASE_URL or pass it as the first argument." >&2
  echo "       use the DIRECT (non-pooled) Neon string." >&2
  exit 1
fi

INTERVAL="${INTERVAL:-1}"                                   # seconds between samples
LOG="${LOG:-$(dirname "$0")/blocked_queries.log}"

# Blocked sessions, each paired with the session blocking it. pg_blocking_pids()
# returns the PIDs holding the lock a waiting session needs.
QUERY="
SELECT
  now()                                    AS sampled_at,
  a.pid                                    AS blocked_pid,
  a.wait_event_type,
  a.state,
  pg_blocking_pids(a.pid)                  AS blocked_by,
  left(regexp_replace(a.query, '\s+', ' ', 'g'), 80) AS query
FROM pg_stat_activity a
WHERE a.datname = current_database()
  AND a.pid <> pg_backend_pid()
  AND (cardinality(pg_blocking_pids(a.pid)) > 0 OR a.wait_event_type = 'Lock')
ORDER BY a.pid;
"

echo "Logging blocked queries every ${INTERVAL}s to: $LOG"
echo "Press Ctrl+C to stop."
echo "===== capture started $(date -Is) =====" >> "$LOG"

trap 'echo "===== capture stopped $(date -Is) =====" >> "$LOG"; exit 0' INT TERM

while true; do
  # -A unaligned, -t tuples-only, -F field separator; errors go to the log too.
  psql "$CONN" -AtF $'\t' -c "$QUERY" >> "$LOG" 2>&1 || echo "[$(date -Is)] psql query failed" >> "$LOG"
  sleep "$INTERVAL"
done
