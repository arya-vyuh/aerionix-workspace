import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { encrypt } from "./crypto";

/**
 * Private object storage. "local" writes AES-GCM-encrypted blobs under STORAGE_DIR (development / single server).
 * "s3" is the intended production driver (private bucket, SSE); it is not wired yet and reports "not configured".
 */
export function storageStatus() {
  const driver = process.env.STORAGE_DRIVER ?? "local";
  if (driver === "s3") return { driver, configured: false, note: "S3 driver selected but not implemented in this release. Files cannot be uploaded until it is wired up." };
  return { driver: "local", configured: true, note: "Local encrypted disk storage (development / single server). Use private object storage in production." };
}
const root = () => resolve(/* turbopackIgnore: true */ process.cwd(), process.env.STORAGE_DIR ?? "storage");
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
function key() { const hex = process.env.DATA_ENCRYPTION_KEY; return hex && hex.length >= 64 ? Buffer.from(hex.slice(0, 64), "hex") : createHash("sha256").update(process.env.SESSION_SECRET ?? "dev-only-secret").digest(); }

export async function putObject(companyId: string, data: Buffer) {
  if (!storageStatus().configured) throw new Error("Storage not configured");
  const k = `${companyId}/${randomUUID()}`;
  const dir = join(/* turbopackIgnore: true */ root(), companyId);
  await mkdir(dir, { recursive: true });
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(data), c.final()]);
  await writeFile(join(/* turbopackIgnore: true */ root(), k), Buffer.concat([iv, c.getAuthTag(), enc]));
  return k;
}
export async function getObject(storageKey: string) {
  if (storageKey.includes("..")) throw new Error("bad key");
  const raw = await readFile(join(/* turbopackIgnore: true */ root(), storageKey));
  const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]);
}
void encrypt;
