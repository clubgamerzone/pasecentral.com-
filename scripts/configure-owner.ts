import { database } from "../src/lib/db";
import { demoMode } from "../src/lib/config";
import { audit, one } from "../src/lib/service";
const email = process.argv[2]?.trim().toLowerCase();
if (demoMode())
  throw Error(
    "La demo ya tiene propietario ficticio; este procedimiento es solo para Supabase conectado",
  );
if (!email || !email.includes("@"))
  throw Error(
    "Uso privado: tsx --env-file-if-exists=.env.local scripts/configure-owner.ts CORREO_VERIFICADO",
  );
await (
  await database()
).transaction(async (tx) => {
  await tx.query("LOCK TABLE platform_owner IN EXCLUSIVE MODE");
  const person = await one(
    tx,
    "SELECT p.id,p.name FROM profiles p JOIN platform_admins a ON a.user_id=p.id JOIN auth.users u ON u.id=p.auth_user_id WHERE lower(p.email)=$1 AND lower(u.email)=$1 AND u.email_confirmed_at IS NOT NULL AND p.deleted_at IS NULL AND p.suspended_at IS NULL",
    [email],
  );
  const old = (await tx.query("SELECT user_id FROM platform_owner")).rows[0];
  if (old && old.user_id !== person.id)
    throw Error(
      "Ya existe otro propietario; este comando no permite sustituirlo",
    );
  await tx.query(
    "INSERT INTO platform_owner(singleton,user_id) VALUES(true,$1) ON CONFLICT DO NOTHING",
    [person.id],
  );
  await audit(
    tx,
    { id: person.id, name: person.name },
    "owner_configured",
    "profile",
    person.id,
    {},
  );
});
console.log(
  "Propietario verificado configurado. No se modificaron ventas ni cuentas.",
);
process.exit(0);
