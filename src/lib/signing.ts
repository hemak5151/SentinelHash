/**
 * ECDSA (P-256) signing of the chain manifest using only Web Crypto.
 *
 * A hash chain alone can be rebuilt by an attacker: edit a frame, recompute
 * every later hash, and the chain looks valid again. Signing the chain digest
 * with a private key that never leaves the device stops that, because the
 * attacker cannot produce a valid signature.
 *
 * The device key is created once and kept in IndexedDB as a NON-extractable
 * CryptoKey, so even page scripts cannot read the private key bytes.
 */

import { bufferToHex, hexToBytes, sha256Hex, type ChainManifest } from "./hashchain";

const DB_NAME = "sentinelhash";
const STORE = "keys";
const KEY_NAME = "device-signing-key";
const ALGO = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN_ALGO = { name: "ECDSA", hash: "SHA-256" } as const;

export interface SignatureStatus {
  /** manifest carries a signature */
  signed: boolean;
  /** signature verifies against the embedded public key */
  valid: boolean;
  keyId: string | null;
  /** signed by the key stored on THIS device */
  thisDevice: boolean;
}

export interface ReferenceStatus {
  frameCount: number;
  signature: SignatureStatus;
  /** frames in the file hash to the manifest's chain digest */
  digestOk: boolean;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadStoredKey(): Promise<CryptoKeyPair | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY_NAME);
    req.onsuccess = () => resolve((req.result as CryptoKeyPair | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function storeKey(pair: CryptoKeyPair): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(pair, KEY_NAME);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Load this device's signing key, creating (and saving) it on first use. */
export async function getDeviceKey(): Promise<CryptoKeyPair> {
  try {
    const stored = await loadStoredKey();
    if (stored) return stored;
  } catch {
    /* IndexedDB unavailable: fall through to an ephemeral key */
  }
  const pair = (await crypto.subtle.generateKey(ALGO, false, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  try {
    await storeKey(pair);
  } catch {
    /* keep the in-memory key for this session */
  }
  return pair;
}

export async function keyIdOf(jwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  const hash = await sha256Hex(new TextEncoder().encode(canonical));
  return hash.slice(0, 16);
}

/** The exact text that gets signed: every manifest field except the signature. */
export function signingPayload(m: ChainManifest): string {
  return [
    m.sessionId,
    m.startedAt,
    m.endedAt,
    m.frameCount,
    m.chainDigest,
    m.genesisHash,
    m.source,
    m.width,
    m.height,
    m.intervalMs,
  ].join("|");
}

/** Return a copy of the manifest with signature, public key and key id. */
export async function signManifest(
  m: ChainManifest,
  pair?: CryptoKeyPair,
): Promise<ChainManifest> {
  const keys = pair ?? (await getDeviceKey());
  const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const sig = await crypto.subtle.sign(
    SIGN_ALGO,
    keys.privateKey,
    new TextEncoder().encode(signingPayload(m)),
  );
  return { ...m, signature: bufferToHex(sig), publicKey: jwk, keyId: await keyIdOf(jwk) };
}

export async function checkManifestSignature(m: ChainManifest): Promise<SignatureStatus> {
  if (!m.signature || !m.publicKey) {
    return { signed: false, valid: false, keyId: null, thisDevice: false };
  }
  try {
    const key = await crypto.subtle.importKey("jwk", m.publicKey, ALGO, false, ["verify"]);
    const sig = hexToBytes(m.signature);
    const valid = await crypto.subtle.verify(
      SIGN_ALGO,
      key,
      sig,
      new TextEncoder().encode(signingPayload(m)),
    );
    const keyId = await keyIdOf(m.publicKey);
    let thisDevice = false;
    try {
      const mine = await getDeviceKey();
      thisDevice = (await keyIdOf(await crypto.subtle.exportKey("jwk", mine.publicKey))) === keyId;
    } catch {
      /* ignore */
    }
    return { signed: true, valid, keyId, thisDevice };
  } catch {
    return { signed: true, valid: false, keyId: null, thisDevice: false };
  }
}
