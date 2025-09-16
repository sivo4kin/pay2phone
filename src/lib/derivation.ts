import { scrypt } from 'scrypt-js';
import * as secp from '@noble/secp256k1';
import { keccak_256 } from '@noble/hashes/sha3';
import { sha256 } from '@noble/hashes/sha256';
import { normalizeE164 } from './phone';

const PAYTO_PHONE_VERSION = 'payto-phone:v1:';
const REJECTION_TAG = 'payto-phone:rej';

function buildSalt(phoneE164: string, nonce: Uint8Array): Uint8Array {
  const tag = new TextEncoder().encode(PAYTO_PHONE_VERSION);
  const phone = new TextEncoder().encode(phoneE164);

  const salt = new Uint8Array(tag.length + phone.length + nonce.length);
  salt.set(tag, 0);
  salt.set(phone, tag.length);
  salt.set(nonce, tag.length + phone.length);

  return salt;
}

async function scryptKdf(input: Uint8Array, salt: Uint8Array): Promise<Uint8Array> {
  const N = 1 << 15; // 32768
  const r = 8;
  const p = 1;
  const dkLen = 32;

  const result = await scrypt(input, salt, N, r, p, dkLen);
  return new Uint8Array(result);
}

function rejectToPriv(kdfOut: Uint8Array): Uint8Array {
  let x = new Uint8Array(kdfOut);

  while (!secp.utils.isValidPrivateKey(x)) {
    const tag = new TextEncoder().encode(REJECTION_TAG);
    const combined = new Uint8Array(tag.length + x.length);
    combined.set(tag, 0);
    combined.set(x, tag.length);
    x = sha256(combined);
  }

  return x;
}

export interface DerivationResult {
  privateKey: Uint8Array;
  address: string;
}

export async function deriveDeterministic(
  phoneRaw: string,
  mode: 'pin' | 'split',
  shareSms: Uint8Array,
  secondFactor: Uint8Array, // SHA256(pin) OR share_alt
  nonce: Uint8Array
): Promise<DerivationResult> {
  const phone = normalizeE164(phoneRaw);

  // Security check: ensure sufficient entropy
  if (shareSms.length < 16) {
    throw new Error('SMS share must be at least 16 bytes');
  }
  if (secondFactor.length < 16) {
    throw new Error('Second factor must be at least 16 bytes');
  }
  if (nonce.length < 16) {
    throw new Error('Nonce must be at least 16 bytes');
  }

  let input: Uint8Array;

  if (mode === 'pin') {
    // PIN mode: concatenate shareSms + SHA256(pin)
    input = new Uint8Array(shareSms.length + secondFactor.length);
    input.set(shareSms, 0);
    input.set(secondFactor, shareSms.length);
  } else {
    // Split mode: SHA256(shareSms + shareAlt)
    const concat = new Uint8Array(shareSms.length + secondFactor.length);
    concat.set(shareSms, 0);
    concat.set(secondFactor, shareSms.length);
    input = sha256(concat);
  }

  const salt = buildSalt(phone, nonce);
  const kdfOut = await scryptKdf(input, salt);
  const privateKey = rejectToPriv(kdfOut);

  // Derive public key and address
  const publicKey = secp.getPublicKey(privateKey, false); // uncompressed
  const addressHash = keccak_256(publicKey.slice(1)); // skip first byte (0x04)
  const address = '0x' + Array.from(addressHash.slice(-20))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  return {
    privateKey,
    address
  };
}

export function generateRandomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function hashPin(pin: string): Uint8Array {
  const pinBytes = new TextEncoder().encode(pin);
  return sha256(pinBytes);
}