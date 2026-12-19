// Encrypted backup envelope: PBKDF2-SHA256 (600k) -> AES-256-GCM.
// Passphrase is never stored in the envelope, repo, or logs.
const subtle = globalThis.crypto.subtle;
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));

async function deriveKey(passphrase, salt, iterations) {
  const base = await subtle.importKey("raw", new TextEncoder().encode(passphrase),
    "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptBackup(plaintextBytes, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = 600000;
  const key = await deriveKey(passphrase, salt, iterations);
  const ct = await subtle.encrypt({ name: "AES-GCM", iv }, key, plaintextBytes);
  return JSON.stringify({
    format: "hta-backup-encrypted-v1", kdf: "PBKDF2-SHA256", iterations,
    salt: b64(salt), iv: b64(iv), ciphertext: b64(new Uint8Array(ct)),
  }, null, 2);
}

export async function decryptBackup(envelopeText, passphrase) {
  const env = JSON.parse(envelopeText);
  if (env.format !== "hta-backup-encrypted-v1") throw new Error("unknown backup format");
  const key = await deriveKey(passphrase, unb64(env.salt), env.iterations);
  const pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64(env.iv) }, key, unb64(env.ciphertext));
  return new Uint8Array(pt);
}
