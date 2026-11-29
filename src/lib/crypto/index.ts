import { argon2id } from 'hash-wasm';

/**
 * 端到端加密核心。
 * - 口令 → Argon2id → KEK，仅用于包裹主密钥 MK；
 * - MK 常驻内存，刷新即失效；
 * - 每个项目经 HKDF 派生独立 DEK，记录使用 AES-GCM + AAD 加密。
 */

export interface KdfParams {
  m: number;
  t: number;
  p: number;
  recoverySalt: string;
}

export interface KeyMaterial {
  id: string;
  kdf: 'argon2id';
  kdf_salt: string;
  kdf_params: KdfParams;
  wrapped_mk: string;
  recovery_wrapped_mk: string | null;
  created_at: string;
  updated_at: string;
}

export interface Envelope {
  v: 1;
  alg: 'AES-GCM';
  iv: string;
  ct: string;
}

export const DEFAULT_KDF: Omit<KdfParams, 'recoverySalt'> = { m: 32768, t: 3, p: 1 };

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64encode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function b64decode(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

/** 统一收敛为 ArrayBuffer 视图，避免 TS 5.7 的 ArrayBufferLike 类型分歧 */
function buf(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes);
}

export function uuid(): string {
  return crypto.randomUUID();
}

async function deriveKek(passphrase: string, salt: Uint8Array, params: Omit<KdfParams, 'recoverySalt'>): Promise<CryptoKey> {
  const raw = await argon2id({
    password: passphrase.normalize('NFKC'),
    salt,
    parallelism: params.p,
    iterations: params.t,
    memorySize: params.m,
    hashLength: 32,
    outputType: 'binary',
  });
  return crypto.subtle.importKey('raw', buf(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function aesWrap(key: CryptoKey, raw: Uint8Array): Promise<string> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(iv) }, key, buf(raw));
  const envelope: Envelope = { v: 1, alg: 'AES-GCM', iv: b64encode(iv), ct: b64encode(new Uint8Array(ct)) };
  return JSON.stringify(envelope);
}

async function aesUnwrap(key: CryptoKey, wrapped: string): Promise<Uint8Array> {
  const envelope = JSON.parse(wrapped) as Envelope;
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: buf(b64decode(envelope.iv)) },
    key,
    buf(b64decode(envelope.ct)),
  );
  return new Uint8Array(plain);
}

/** 生成易抄写的恢复码：6 组 4 位 base32 */
export function generateRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(24);
  let out = '';
  for (let i = 0; i < 24; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
    if ((i + 1) % 4 === 0 && i !== 23) out += '-';
  }
  return out;
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function createVault(passphrase: string, ownerId: string): Promise<{
  keyMaterial: KeyMaterial;
  mk: Uint8Array;
  recoveryCode: string;
}> {
  const salt = randomBytes(16);
  const recoverySalt = randomBytes(16);
  const params = { ...DEFAULT_KDF, recoverySalt: b64encode(recoverySalt) };

  const kek = await deriveKek(passphrase, salt, DEFAULT_KDF);
  const mk = randomBytes(32);
  const wrapped_mk = await aesWrap(kek, mk);

  const recoveryCode = generateRecoveryCode();
  const recoveryKek = await deriveKek(normalizeRecoveryCode(recoveryCode), recoverySalt, DEFAULT_KDF);
  const recovery_wrapped_mk = await aesWrap(recoveryKek, mk);

  const now = new Date().toISOString();
  return {
    keyMaterial: {
      id: ownerId,
      kdf: 'argon2id',
      kdf_salt: b64encode(salt),
      kdf_params: params,
      wrapped_mk,
      recovery_wrapped_mk,
      created_at: now,
      updated_at: now,
    },
    mk,
    recoveryCode,
  };
}

export async function unlockVault(keyMaterial: KeyMaterial, passphrase: string): Promise<Uint8Array> {
  const { m, t, p } = keyMaterial.kdf_params;
  const kek = await deriveKek(passphrase, b64decode(keyMaterial.kdf_salt), { m, t, p });
  return aesUnwrap(kek, keyMaterial.wrapped_mk);
}

/** 用当前主密钥重新包裹新口令，返回更新后的密钥资料（不改变恢复码） */
export async function rewrapWithPassphrase(
  keyMaterial: KeyMaterial,
  mk: Uint8Array,
  passphrase: string,
): Promise<KeyMaterial> {
  const salt = randomBytes(16);
  const kek = await deriveKek(passphrase, salt, DEFAULT_KDF);
  const wrapped_mk = await aesWrap(kek, mk);
  return {
    ...keyMaterial,
    kdf_salt: b64encode(salt),
    wrapped_mk,
    updated_at: new Date().toISOString(),
  };
}

/** 用当前主密钥重新生成恢复码，返回新的密钥资料与恢复码 */
export async function rewrapRecovery(
  keyMaterial: KeyMaterial,
  mk: Uint8Array,
): Promise<{ keyMaterial: KeyMaterial; recoveryCode: string }> {
  const recoverySalt = randomBytes(16);
  const recoveryCode = generateRecoveryCode();
  const recoveryKek = await deriveKek(normalizeRecoveryCode(recoveryCode), recoverySalt, DEFAULT_KDF);
  const recovery_wrapped_mk = await aesWrap(recoveryKek, mk);
  return {
    keyMaterial: {
      ...keyMaterial,
      kdf_params: { ...keyMaterial.kdf_params, recoverySalt: b64encode(recoverySalt) },
      recovery_wrapped_mk,
      updated_at: new Date().toISOString(),
    },
    recoveryCode,
  };
}

export async function unlockWithRecovery(keyMaterial: KeyMaterial, code: string): Promise<Uint8Array> {
  if (!keyMaterial.recovery_wrapped_mk) throw new Error('该账户没有恢复码');
  const { m, t, p } = keyMaterial.kdf_params;
  const kek = await deriveKek(normalizeRecoveryCode(code), b64decode(keyMaterial.kdf_params.recoverySalt), { m, t, p });
  return aesUnwrap(kek, keyMaterial.recovery_wrapped_mk);
}

async function hkdf(mk: Uint8Array, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', buf(mk), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('wen:v1'), info: enc.encode(info) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

const keyCache = new Map<string, Promise<CryptoKey>>();

export function projectKey(mk: Uint8Array, projectId: string): Promise<CryptoKey> {
  const cacheKey = `${projectId}:${mk.byteLength}`;
  let key = keyCache.get(cacheKey);
  if (!key) {
    key = hkdf(mk, `project-dek:${projectId}`);
    keyCache.set(cacheKey, key);
  }
  return key;
}

export function ideasKey(mk: Uint8Array): Promise<CryptoKey> {
  let key = keyCache.get('ideas');
  if (!key) {
    key = hkdf(mk, 'ideas-dek');
    keyCache.set('ideas', key);
  }
  return key;
}

export function clearKeyCache(): void {
  keyCache.clear();
}

/** 加密任意 JSON 值，返回信封字符串 */
export async function encryptJson(key: CryptoKey, value: unknown, aad: string): Promise<string> {
  const iv = randomBytes(12);
  const plain = enc.encode(JSON.stringify(value));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: buf(iv), additionalData: enc.encode(aad) },
    key,
    buf(plain),
  );
  const envelope: Envelope = { v: 1, alg: 'AES-GCM', iv: b64encode(iv), ct: b64encode(new Uint8Array(ct)) };
  return JSON.stringify(envelope);
}

/** 解密信封字符串为 JSON 值 */
export async function decryptJson<T>(key: CryptoKey, envelopeText: string | null | undefined, aad: string): Promise<T | null> {
  if (!envelopeText) return null;
  try {
    const envelope = JSON.parse(envelopeText) as Envelope;
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: buf(b64decode(envelope.iv)), additionalData: enc.encode(aad) },
      key,
      buf(b64decode(envelope.ct)),
    );
    return JSON.parse(dec.decode(plain)) as T;
  } catch {
    return null;
  }
}

/** 加密纯文本字段 */
export function encryptText(key: CryptoKey, value: string, aad: string): Promise<string> {
  return encryptJson(key, value, aad);
}

export async function decryptText(key: CryptoKey, value: string | null | undefined, aad: string): Promise<string> {
  return (await decryptJson<string>(key, value, aad)) ?? '';
}
