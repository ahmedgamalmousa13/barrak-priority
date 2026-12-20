// Server-only PIN gate. The salted hash lives in Lovable Cloud (pin_settings), never in the
// Google Sheet and never in the browser bundle. Unlocked devices carry an encrypted cookie.
import { useSession } from "@tanstack/react-start/server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PIN_LOCK_MINUTES, PIN_MAX_FAILURES, PIN_REMEMBER_DAYS, type PinResult, type PinStatus } from "./pin";

type PinSession = { v?: number };

// Built per call: env is injected per request. SameSite=None keeps the cookie in the preview iframe.
function sessionConfig() {
  const password = process.env["SESSION_SECRET"];
  if (!password) throw new Error("SESSION_SECRET is not set");
  return {
    password,
    name: "pin-gate",
    maxAge: 60 * 60 * 24 * PIN_REMEMBER_DAYS,
    cookie: { httpOnly: true, secure: true, sameSite: "none" as const, path: "/" },
  };
}

const toHex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hashPin(pin: string, salt: string): Promise<string> {
  const pepper = process.env["PIN_PEPPER"];
  if (!pepper) throw new Error("PIN_PEPPER is not set");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(`${pin}:${pepper}`), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 100_000 },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

const newSalt = () => toHex(crypto.getRandomValues(new Uint8Array(16)));

function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readRow() {
  const { data, error } = await supabaseAdmin
    .from("pin_settings")
    .select("pin_hash, salt, session_version")
    .maybeSingle();
  if (error) throw new Error(`pin_settings read failed: ${error.message}`);
  return data;
}

export async function pinStatus(): Promise<PinStatus> {
  const row = await readRow();
  if (!row) return { configured: false, unlocked: false };
  const session = await useSession<PinSession>(sessionConfig());
  return { configured: true, unlocked: session.data.v === row.session_version };
}

/** True only when a PIN exists and this device's cookie matches its current version. */
export async function isUnlocked(): Promise<boolean> {
  return (await pinStatus()).unlocked;
}

/** First-run setup: works only while no PIN exists. */
export async function setupPin(pin: string): Promise<PinResult> {
  const salt = newSalt();
  const { data, error } = await supabaseAdmin
    .from("pin_settings")
    .insert({ pin_hash: await hashPin(pin, salt), salt })
    .select("session_version")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, message: "تم تعيين رقم سري من قبل. أدخله للدخول." };
    throw new Error(`pin_settings insert failed: ${error.message}`);
  }
  const session = await useSession<PinSession>(sessionConfig());
  await session.update({ v: data.session_version });
  return { ok: true };
}

type Checked = { ok: true; sessionVersion: number } | { ok: false; message: string };

/** Counts the attempt in the database first, then checks the PIN. */
async function checkPin(pin: string): Promise<Checked> {
  const { data, error } = await supabaseAdmin.rpc("pin_claim_attempt");
  if (error) throw new Error(`pin_claim_attempt failed: ${error.message}`);
  const claim = data?.[0];
  const lockedMessage = (until: string) => {
    const minutes = Math.max(1, Math.ceil((new Date(until).getTime() - Date.now()) / 60_000));
    return `تم إيقاف الإدخال بعد ${PIN_MAX_FAILURES} محاولات خاطئة. حاول بعد ${minutes} دقيقة.`;
  };
  if (!claim?.allowed) {
    return {
      ok: false,
      message: claim?.locked_until ? lockedMessage(claim.locked_until) : "لم يُعيَّن رقم سري بعد.",
    };
  }
  const row = await readRow();
  if (!row || !sameHash(await hashPin(pin, row.salt), row.pin_hash)) {
    return {
      ok: false,
      message: claim.locked_until
        ? `رقم سري غير صحيح. ${lockedMessage(claim.locked_until)}`
        : `رقم سري غير صحيح. يُقفل الإدخال ${PIN_LOCK_MINUTES} دقائق بعد ${PIN_MAX_FAILURES} محاولات خاطئة.`,
    };
  }
  const { error: resetError } = await supabaseAdmin
    .from("pin_settings")
    .update({ failed_attempts: 0, locked_until: null })
    .eq("id", true);
  if (resetError) throw new Error(`pin_settings reset failed: ${resetError.message}`);
  return { ok: true, sessionVersion: row.session_version };
}

export async function unlockWithPin(pin: string): Promise<PinResult> {
  const checked = await checkPin(pin);
  if (!checked.ok) return checked;
  const session = await useSession<PinSession>(sessionConfig());
  await session.update({ v: checked.sessionVersion });
  return { ok: true };
}

/** Needs an unlocked device and the current PIN. Signs every other device out. */
export async function changePin(currentPin: string, nextPin: string): Promise<PinResult> {
  if (!(await isUnlocked())) return { ok: false, message: "انتهت الجلسة. أدخل الرقم السري من جديد." };
  const checked = await checkPin(currentPin);
  if (!checked.ok) return checked;
  const salt = newSalt();
  const sessionVersion = checked.sessionVersion + 1;
  const { error } = await supabaseAdmin
    .from("pin_settings")
    .update({
      pin_hash: await hashPin(nextPin, salt),
      salt,
      session_version: sessionVersion,
      updated_at: new Date().toISOString(),
    })
    .eq("id", true);
  if (error) throw new Error(`pin_settings update failed: ${error.message}`);
  const session = await useSession<PinSession>(sessionConfig());
  await session.update({ v: sessionVersion });
  return { ok: true };
}

export async function lockDevice(): Promise<void> {
  const session = await useSession<PinSession>(sessionConfig());
  await session.clear();
}
