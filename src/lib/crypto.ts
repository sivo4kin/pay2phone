import { sha256 } from '@noble/hashes/sha256';
import { base64url } from '@scure/base';

export interface ClaimMessage {
  v: number;
  mode: 'pin' | 'split';
  phone_hint: string;
  share_sms: string;
  nonce: string;
  exp: number;
}

export function hmacSign(keyHex: string, payload: string): string {
  // Proper HMAC-SHA256 implementation
  const key = hexToUint8Array(keyHex.replace(/^0x/, ''));
  const data = new TextEncoder().encode(payload);
  
  // HMAC constants
  const blockSize = 64; // SHA256 block size
  const opad = 0x5c;
  const ipad = 0x36;
  
  // Prepare key
  let hmacKey = new Uint8Array(blockSize);
  if (key.length > blockSize) {
    // If key is longer than block size, hash it first
    const hashedKey = sha256(key);
    hmacKey.set(hashedKey);
  } else {
    // If key is shorter, pad with zeros
    hmacKey.set(key);
  }
  
  // Create inner and outer key pads
  const innerKeyPad = new Uint8Array(blockSize);
  const outerKeyPad = new Uint8Array(blockSize);
  
  for (let i = 0; i < blockSize; i++) {
    innerKeyPad[i] = hmacKey[i] ^ ipad;
    outerKeyPad[i] = hmacKey[i] ^ opad;
  }
  
  // Inner hash: H(K ⊕ ipad || message)
  const innerData = new Uint8Array(blockSize + data.length);
  innerData.set(innerKeyPad);
  innerData.set(data, blockSize);
  const innerHash = sha256(innerData);
  
  // Outer hash: H(K ⊕ opad || inner_hash)
  const outerData = new Uint8Array(blockSize + innerHash.length);
  outerData.set(outerKeyPad);
  outerData.set(innerHash, blockSize);
  const finalHash = sha256(outerData);
  
  return base64url.encode(finalHash);
}

export async function hmacVerify(keyHex: string, payload: string, signature: string): Promise<boolean> {
  try {
    const expected = hmacSign(keyHex, payload);
    return expected === signature;
  } catch {
    return false;
  }
}

export function createClaimLink(
  message: ClaimMessage,
  hmacKey: string,
  baseUrl: string = import.meta.env.VITE_APP_DOMAIN || 'http://localhost:5173'
): string {
  const messageStr = JSON.stringify(message);
  const encodedMessage = base64url.encode(new TextEncoder().encode(messageStr));
  const mac = hmacSign(hmacKey, messageStr);

  return `${baseUrl}/claim?m=${encodedMessage}&mac=${mac}`;
}

export function parseClaimLink(url: string): { message: ClaimMessage; mac: string } | null {
  try {
    const urlObj = new URL(url);
    const m = urlObj.searchParams.get('m');
    const mac = urlObj.searchParams.get('mac');

    if (!m || !mac) return null;

    const messageBytes = base64url.decode(m);
    const messageStr = new TextDecoder().decode(messageBytes);
    const message = JSON.parse(messageStr) as ClaimMessage;

    return { message, mac };
  } catch {
    return null;
  }
}

export function hexToUint8Array(hex: string): Uint8Array {
  const cleanHex = hex.replace(/^0x/, '');
  if (cleanHex.length % 2 !== 0) {
    throw new Error('Invalid hex string length');
  }

  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = parseInt(cleanHex.substr(i, 2), 16);
  }
  return bytes;
}

export function uint8ArrayToHex(bytes: Uint8Array): string {
  return '0x' + Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export function obscurePhone(phone: string): string {
  if (phone.length <= 4) return phone;

  const start = phone.slice(0, 4);
  const end = phone.slice(-3);
  const middle = '*'.repeat(phone.length - 7);

  return start + middle + end;
}

export function generateNonce(length: number = 32): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function isExpired(expTimestamp: number): boolean {
  return Date.now() / 1000 > expTimestamp;
}

export function getExpirationTime(hoursFromNow: number = 72): number {
  return Math.floor(Date.now() / 1000) + (hoursFromNow * 3600);
}