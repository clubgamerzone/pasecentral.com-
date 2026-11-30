import {
  configured,
  required,
  demoMode,
  appEnvironment,
} from "../src/lib/config";
import { Client } from "pg";

// No migrations, fixtures, business records or credential values are printed.
// Explicit READ ONLY transaction protects against accidental future SQL writes.
if (demoMode())
  throw new Error("Usa la configuración conectada para esta inspección.");
const url = new URL(required("DATABASE_URL"));
const ca = configured("DATABASE_SSL_CA")?.replaceAll("\\n", "\n");
if (ca)
  for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert"])
    url.searchParams.delete(key);
const client = new Client({
  connectionString: url.toString(),
  ...(ca ? { ssl: { ca, rejectUnauthorized: true } } : {}),
  connectionTimeoutMillis: 10000,
});
try {
  await client.connect();
  await client.query("BEGIN READ ONLY");
  await client.query("SET LOCAL statement_timeout='15s'");
  const tables = (
    await client.query(`
    SELECT c.relname AS name,c.relrowsecurity AS rls,
      has_table_privilege('anon',c.oid,'INSERT,UPDATE,DELETE') AS anon_write,
      has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE') AS authenticated_write
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname
  `)
  ).rows;
  const sensitive = (
    await client.query(`
    SELECT table_name,column_name,
      has_column_privilege('anon',format('%I.%I',table_schema,table_name),column_name,'SELECT') AS anon_read,
      has_column_privilege('authenticated',format('%I.%I',table_schema,table_name),column_name,'SELECT') AS authenticated_read
    FROM information_schema.columns WHERE table_schema='public'
      AND (column_name LIKE '%encrypted%' OR column_name IN ('credential_hash','share_hash','token_hash'))
    ORDER BY table_name,column_name
  `)
  ).rows;
  const buckets = (
    await client.query(
      "SELECT id,public FROM storage.buckets WHERE id IN ('tickets','avatars','event-images') ORDER BY id",
    )
  ).rows;
  const migrations = (
    await client.query("SELECT name FROM schema_migrations ORDER BY name")
  ).rows;
  await client.query("ROLLBACK");
  console.log(
    JSON.stringify(
      {
        environment: appEnvironment(),
        readOnly: true,
        tableCount: tables.length,
        tablesWithoutRls: tables.filter((t) => !t.rls).map((t) => t.name),
        browserWriteGrants: tables.filter(
          (t) => t.anon_write || t.authenticated_write,
        ),
        sensitiveColumnCount: sensitive.length,
        sensitiveBrowserReadGrants: sensitive.filter(
          (c) => c.anon_read || c.authenticated_read,
        ),
        buckets,
        migrations,
      },
      null,
      2,
    ),
  );
} catch (error) {
  // PG error messages can contain connection details. Keep output redacted.
  console.error(
    "Inspección fallida",
    error instanceof Error ? error.name : "UnknownError",
    (error as { code?: string }).code ?? "",
  );
  process.exitCode = 1;
} finally {
  await client.end();
}
