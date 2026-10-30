// Fahrplan 18 E1 — Admin-Nutzerverwaltung. Ersetzt admin-api/athletes.js:
// listUsers() liefert jetzt alle Rollen (vorher role=eq.athlete-Filter),
// zusaetzlich role/isAdmin/bannedUntil je Zeile. Neu dazu: banUser/
// unbanUser/deleteUser/resendUserLink, jede schreibt eine
// admin_audit_log-Zeile (Migration 0044).
//
// Fahrplan 29 V2: setVerifiedAuthor() schaltet profiles.is_verified_author (Migration 0071) —
// verifizierte Autoren veroeffentlichen Rezepte ohne Admin-Freigabe. Die Aktion steht im
// Audit-Log (Migration 0072) und wird VOR der Aenderung aufgezeichnet.

const { selectParam } = require("./db-contract");

async function fetchJson(url, env, fetchImpl, label, init = {}) {
  let res;
  try {
    res = await fetchImpl(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new Error(`${label} nicht erreichbar`);
  }
  if (!res.ok) {
    throw new Error(`${label} antwortete mit ${res.status}`);
  }
  return res.json();
}

// Zeilen sind absteigend nach updated_at sortiert — der erste Treffer je
// Besitzer-Spalte ist damit schon der jüngste.
function latestPerOwner(rows, ownerColumn, area) {
  const result = new Map();
  for (const row of rows) {
    const owner = row[ownerColumn];
    if (owner && !result.has(owner)) {
      result.set(owner, { updatedAt: row.updated_at, area });
    }
  }
  return result;
}

function pickLatest(candidates) {
  let best = null;
  for (const candidate of candidates) {
    if (candidate && (!best || new Date(candidate.updatedAt) > new Date(best.updatedAt))) {
      best = candidate;
    }
  }
  return best;
}

async function listUsers(env, fetchImpl = fetch) {
  let usersBody;
  let profiles;
  let planCardRows;
  let syncConfigRows;
  try {
    [usersBody, profiles, planCardRows, syncConfigRows] = await Promise.all([
      fetchJson(`${env.GOTRUE_INTERNAL_URL}/admin/users`, env, fetchImpl, "GoTrue"),
      fetchJson(
        `${env.POSTGREST_INTERNAL_URL}/profiles?select=${selectParam("profiles_list")}`,
        env,
        fetchImpl,
        "PostgREST"
      ),
      fetchJson(
        `${env.POSTGREST_INTERNAL_URL}/plan_cards?select=${selectParam("plan_cards_updated")}&order=updated_at.desc`,
        env,
        fetchImpl,
        "PostgREST"
      ),
      fetchJson(
        `${env.POSTGREST_INTERNAL_URL}/athlete_sync_config?select=${selectParam("athlete_sync_config_updated")}&order=updated_at.desc`,
        env,
        fetchImpl,
        "PostgREST"
      ),
    ]);
  } catch (err) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: err.message } };
  }

  const usersById = new Map(
    (Array.isArray(usersBody?.users) ? usersBody.users : []).map((user) => [user.id, user])
  );
  const planCardLatest = latestPerOwner(planCardRows, "athlete_id", "Trainingsplan");
  const syncConfigLatest = latestPerOwner(syncConfigRows, "profile_id", "Sync-Einstellungen");

  const users = profiles.map((profile) => {
    const user = usersById.get(profile.id) ?? null;
    const latest = pickLatest([
      { updatedAt: profile.updated_at, area: "Profil" },
      planCardLatest.get(profile.id) ?? null,
      syncConfigLatest.get(profile.id) ?? null,
    ]);
    return {
      id: profile.id,
      email: user?.email ?? null,
      displayName: profile.display_name ?? null,
      role: profile.role,
      isAdmin: profile.is_admin === true,
      isVerifiedAuthor: profile.is_verified_author === true,
      hasPassword: profile.has_password === true,
      bannedUntil: user?.banned_until ?? null,
      lastSignInAt: user?.last_sign_in_at ?? null,
      lastChangedAt: latest?.updatedAt ?? null,
      lastChangedArea: latest?.area ?? null,
    };
  });

  return { ok: true, users };
}

// Audit-Log-Schreibfehler: ban/unban lassen die Hauptaktion nicht
// rueckgaengig (GoTrue ist bereits gesperrt/entsperrt), aber delete/resend
// scheitern am Audit-Log, da sie destruktiv/takeover-faehig sind — kein
// stiller Verlust der Nachvollziehbarkeit.
// HINWEIS: Bei delete/resend wird das Audit VOR der GoTrue-Aktion geschrieben
// (um zu verhindern, dass ein Live-Token ohne Aufzeichnung ausgegeben wird).
// Ein Audit-Eintrag fuer diese Aktionen dokumentiert daher einen VERSUCH, der
// anschliessend an GoTrue scheitern kann — die tatsaechliche Ausfuehrung muss
// gegen die GoTrue-Daten geprueft werden, nicht allein aus dem Audit-Log.
async function writeAuditLog(env, fetchImpl, { actorId, targetUserId, targetEmail, action, details }) {
  try {
    const res = await fetchImpl(`${env.POSTGREST_INTERNAL_URL}/admin_audit_log`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        actor_id: actorId,
        target_user_id: targetUserId,
        target_email: targetEmail ?? null,
        action,
        details: details ?? null,
      }),
    });
    // fetch loest auch bei 4xx/5xx normal auf (z. B. fehlender Grant, RLS,
    // Constraint) — ohne diesen Check gaelte ein abgelehnter Insert als
    // geschrieben und delete/resend liefen ohne Audit-Eintrag weiter.
    if (!res.ok) {
      console.error(`admin_audit_log write failed: HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("admin_audit_log write failed:", err);
    return false;
  }
}

// ban_duration ist GoTrues eigener Admin-Update-Parameter: ein Duration-
// String setzt banned_until = now()+Duration, "none" hebt eine Sperre wieder
// auf. ~100 Jahre ist praktisch dauerhaft, ohne ein eigenes Dauer-Feld zu
// brauchen (s. Fahrplan 18 Nicht-Ziele).
async function banUser(userId, actorId, env, fetchImpl = fetch) {
  let res;
  try {
    res = await fetchImpl(`${env.GOTRUE_INTERNAL_URL}/admin/users/${userId}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ban_duration: "876000h" }),
    });
  } catch {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "GoTrue nicht erreichbar" } };
  }
  if (!res.ok) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "GoTrue-Fehler" } };
  }
  await writeAuditLog(env, fetchImpl, { actorId, targetUserId: userId, action: "ban" });
  return { ok: true };
}

async function unbanUser(userId, actorId, env, fetchImpl = fetch) {
  let res;
  try {
    res = await fetchImpl(`${env.GOTRUE_INTERNAL_URL}/admin/users/${userId}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ban_duration: "none" }),
    });
  } catch {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "GoTrue nicht erreichbar" } };
  }
  if (!res.ok) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "GoTrue-Fehler" } };
  }
  await writeAuditLog(env, fetchImpl, { actorId, targetUserId: userId, action: "unban" });
  return { ok: true };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Verifizierter Autor an/aus (Fahrplan 29 V-2). Die Rolle des Zielprofils spielt keine Rolle.
// Das Audit-Log wird VOR der Aenderung geschrieben (wie delete/resend): eine vertrauensbildende
// Aktion ohne Aufzeichnung gibt es nicht, bei Fehler wird nichts geaendert. PostgREST bekommt
// `return=minimal`: der Dienst hat nur Spaltenrechte auf profiles, "return=representation"
// wuerde alle Spalten zurueckgeben wollen und mit 42501 scheitern.
async function setVerifiedAuthor(userId, value, actorId, env, fetchImpl = fetch) {
  const notFound = { ok: false, status: 404, error: { code: "NO_DATA", message: "Nutzer nicht gefunden" } };
  if (typeof userId !== "string" || !UUID_RE.test(userId)) return notFound;

  let rows;
  try {
    rows = await fetchJson(
      `${env.POSTGREST_INTERNAL_URL}/profiles?id=eq.${userId}&select=${selectParam("profiles_id")}`,
      env,
      fetchImpl,
      "PostgREST"
    );
  } catch (err) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: err.message } };
  }
  if (!Array.isArray(rows) || rows.length === 0) return notFound;

  const auditWritten = await writeAuditLog(env, fetchImpl, {
    actorId,
    targetUserId: userId,
    action: value ? "verify_author" : "unverify_author",
    details: { isVerifiedAuthor: value },
  });
  if (!auditWritten) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "Audit-Log nicht schreibbar" } };
  }

  let res;
  try {
    res = await fetchImpl(`${env.POSTGREST_INTERNAL_URL}/profiles?id=eq.${userId}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ is_verified_author: value }),
    });
  } catch {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "PostgREST nicht erreichbar" } };
  }
  if (!res.ok) {
    return { ok: false, status: 502, error: { code: "HTTP", message: `PostgREST antwortete mit ${res.status}` } };
  }
  return { ok: true, isVerifiedAuthor: value };
}

// confirmEmail wird serverseitig geprueft (nicht nur clientseitig) — sonst
// ist die Bestaetigung nur Show. Trim + case-insensitiv, wie bei einer
// "tippe die E-Mail zur Bestaetigung"-Eingabe ueblich.
async function deleteUser(userId, confirmEmail, actorId, env, fetchImpl = fetch) {
  let userBody;
  try {
    userBody = await fetchJson(`${env.GOTRUE_INTERNAL_URL}/admin/users/${userId}`, env, fetchImpl, "GoTrue");
  } catch (err) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: err.message } };
  }
  const email = userBody?.email ?? null;
  const confirmed = typeof confirmEmail === "string" ? confirmEmail.trim().toLowerCase() : "";
  if (!email || !confirmed || confirmed !== email.trim().toLowerCase()) {
    return { ok: false, status: 400, error: { code: "SCHEMA", message: "E-Mail stimmt nicht ueberein" } };
  }

  // Profil-Daten fuers Audit-Log lesen
  let profileRows = [];
  try {
    profileRows = await fetchJson(
      `${env.POSTGREST_INTERNAL_URL}/profiles?id=eq.${userId}&select=${selectParam("profiles_audit")}`,
      env,
      fetchImpl,
      "PostgREST"
    );
  } catch {
    // Profil-Read schlaegt fehl -> wir schreiben das Audit trotzdem
    // ohne details (der Delete selbst soll trotzdem durchgehen, wenn
    // das GoTrue-Konto existiert).
  }

  // Audit-Log VOR dem eigentlichen Loeschen — bei Fehler abbrechen
  const auditWritten = await writeAuditLog(env, fetchImpl, {
    actorId,
    targetUserId: userId,
    targetEmail: email,
    action: "delete",
    details: profileRows[0] ?? null,
  });
  if (!auditWritten) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "Audit-Log nicht schreibbar" } };
  }

  let res;
  try {
    res = await fetchImpl(`${env.GOTRUE_INTERNAL_URL}/admin/users/${userId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
    });
  } catch {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "GoTrue nicht erreichbar" } };
  }

  if (!res.ok) {
    let body = null;
    try {
      body = await res.json();
    } catch {
      // body bleibt null
    }
    return {
      ok: false,
      status: 409,
      error: { code: "HTTP", message: body?.msg ?? "Loeschen fehlgeschlagen (verknuepfte Daten?)" },
    };
  }

  return { ok: true };
}

// Ein Weg fuer zwei Faelle: has_password === false -> Reste-Invite,
// has_password === true -> vergessenes Passwort. GEGEN GOTRUE ist das
// IMMER ein "recovery"-generate_link, nicht "invite" (live gegen den
// lokalen Self-Host-Stack gefunden, Fahrplan 18 E2-Verifikation): GoTrues
// "invite" generate_link scheitert mit 422 email_exists fuer JEDEN
// bereits existierenden Nutzer, unabhaengig vom Passwort-Status (dasselbe
// Verhalten, das invite.js::sendInvite() fuer eine neue Einladung an eine
// bereits registrierte Adresse absichtlich als 409 durchreicht) — ein
// "Link erneut senden" adressiert per Definition einen bereits
// existierenden Account, "invite" waere also nie erfolgreich. "recovery"
// funktioniert auf jedem existierenden Account unabhaengig vom Passwort-
// Status. `type` im Rueckgabewert (geht als URL-Parameter in
// verifyInviteToken() ein) muss deshalb ebenfalls durchgehend "recovery"
// sein — er muss zum tatsaechlich von GoTrue signierten OTP-Typ passen,
// sonst schlaegt verifyOtp() fehl. Die Audit-Log-Aktion bleibt trotzdem
// nach has_password unterschieden (resend_invite/resend_recovery) — rein
// informativ, warum der Link erneut verschickt wurde.
async function resendUserLink(userId, actorId, env, fetchImpl = fetch) {
  let profileRows;
  try {
    profileRows = await fetchJson(
      `${env.POSTGREST_INTERNAL_URL}/profiles?id=eq.${userId}&select=${selectParam("profiles_has_password")}`,
      env,
      fetchImpl,
      "PostgREST"
    );
  } catch (err) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: err.message } };
  }
  const hasPassword = Array.isArray(profileRows) && profileRows[0]?.has_password === true;

  let userBody;
  try {
    userBody = await fetchJson(`${env.GOTRUE_INTERNAL_URL}/admin/users/${userId}`, env, fetchImpl, "GoTrue");
  } catch (err) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: err.message } };
  }
  const email = userBody?.email ?? null;
  if (!email) {
    return { ok: false, status: 404, error: { code: "NO_DATA", message: "Nutzer nicht gefunden" } };
  }

  const type = "recovery";
  const action = hasPassword ? "resend_recovery" : "resend_invite";

  // Audit-Log VOR dem GoTrue-Aufruf — bei Fehler keinen Token ausstellen
  const auditWritten = await writeAuditLog(env, fetchImpl, {
    actorId,
    targetUserId: userId,
    targetEmail: email,
    action,
    details: { type },
  });
  if (!auditWritten) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "Audit-Log nicht schreibbar" } };
  }

  let res;
  try {
    res = await fetchImpl(`${env.GOTRUE_INTERNAL_URL}/admin/generate_link`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ type, email }),
    });
  } catch {
    return { ok: false, status: 502, error: { code: "NETWORK", message: "GoTrue nicht erreichbar" } };
  }

  let body = null;
  try {
    body = await res.json();
  } catch {
    // body bleibt null
  }
  if (!res.ok) {
    return { ok: false, status: 502, error: { code: "NETWORK", message: body?.msg ?? "GoTrue-Fehler" } };
  }

  return { ok: true, hashedToken: body?.hashed_token ?? null, type };
}

module.exports = {
  listUsers,
  banUser,
  unbanUser,
  deleteUser,
  resendUserLink,
  setVerifiedAuthor,
  fetchJson,
  writeAuditLog,
};
