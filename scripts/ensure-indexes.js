// Builds the leads location-filter indexes (state / city / zip) in the background.
//
// Run from startup.sh *without* waiting, so the server (and Railway's 60s
// healthcheck) is never blocked: on 20M rows each build can take minutes.
// CREATE INDEX CONCURRENTLY keeps the table readable and writable meanwhile.
// Safe to run on every boot — existing valid indexes are left alone.
const postgres = require('postgres');

const INDEXES = [
  ['idx_leads_state_lower', 'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_leads_state_lower ON leads (lower(state))'],
  ['idx_leads_city_lower', 'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_leads_city_lower ON leads (lower(city) text_pattern_ops)'],
  ['idx_leads_zip', 'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_leads_zip ON leads (zip varchar_pattern_ops)'],
];
const LOCK_KEY = 728364501; // arbitrary, unique to this script

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  // max: 1 → the advisory lock and the builds share one session
  const sql = postgres(url, { max: 1, connect_timeout: 15, onnotice: () => {} });
  try {
    // Only one container builds at a time (overlapping deploys / replicas)
    const [{ locked }] = await sql`SELECT pg_try_advisory_lock(${LOCK_KEY}) AS locked`;
    if (!locked) {
      console.log('[indexes] another instance is building, skipping');
      return;
    }
    let built = 0;
    for (const [name, ddl] of INDEXES) {
      try {
        // A CONCURRENTLY build that was interrupted leaves an INVALID index
        // behind that IF NOT EXISTS would silently keep — drop it first.
        const invalid = await sql`
          SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
          WHERE c.relname = ${name} AND NOT i.indisvalid`;
        if (invalid.length > 0) {
          console.log(`[indexes] dropping invalid ${name}`);
          await sql.unsafe(`DROP INDEX CONCURRENTLY IF EXISTS ${name}`);
        }
        const exists = await sql`SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = ${name}`;
        if (exists.length > 0) continue;
        const start = Date.now();
        console.log(`[indexes] building ${name}...`);
        await sql.unsafe(ddl);
        built++;
        console.log(`[indexes] ${name} ready in ${Math.round((Date.now() - start) / 1000)}s`);
      } catch (e) {
        console.error(`[indexes] ${name} failed:`, e.message);
      }
    }
    // Expression indexes only get planner statistics on the next ANALYZE;
    // without them the planner misestimates and may ignore the new indexes.
    // Also checked on later boots, in case a build finished but the container
    // was stopped before ANALYZE ran.
    const stats = await sql`
      SELECT DISTINCT tablename FROM pg_stats
      WHERE schemaname = 'public' AND tablename IN ('idx_leads_state_lower', 'idx_leads_city_lower')`;
    if (built > 0 || stats.length < 2) {
      await sql`ANALYZE leads`;
      console.log('[indexes] analyzed leads');
    }
  } finally {
    await sql.end();
  }
}

main().catch((e) => console.error('[indexes] failed:', e.message));
