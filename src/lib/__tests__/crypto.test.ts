import { describe, it, expect } from 'vitest';
import {
  hmacSign,
  hmacVerify,
  createClaimLink,
  parseClaimLink,
  hexToUint8Array,
  uint8ArrayToHex,
  obscurePhone,
  generateNonce,
  isExpired,
  getExpirationTime,
  ClaimMessage
} from '../crypto';

describe('crypto', () => {
  const testHmacKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  describe('hmacSign and hmacVerify', () => {
    it('should sign and verify correctly', async () => {
      const payload = 'test message';
      const signature = hmacSign(testHmacKey, payload);

      expect(signature).toBeTruthy();
      expect(typeof signature).toBe('string');

      const isValid = await hmacVerify(testHmacKey, payload, signature);
      expect(isValid).toBe(true);
    });

    it('should fail verification with wrong key', async () => {
      const payload = 'test message';
      const signature = hmacSign(testHmacKey, payload);

      const wrongKey = '1111111111111111111111111111111111111111111111111111111111111111';
      const isValid = await hmacVerify(wrongKey, payload, signature);
      expect(isValid).toBe(false);
    });

    it('should fail verification with tampered payload', async () => {
      const payload = 'test message';
      const signature = hmacSign(testHmacKey, payload);

      const isValid = await hmacVerify(testHmacKey, 'tampered message', signature);
      expect(isValid).toBe(false);
    });
  });

  describe('createClaimLink and parseClaimLink', () => {
    const testMessage: ClaimMessage = {
      v: 1,
      mode: 'pin',
      phone_hint: '+123****890',
      share_sms: '0x' + '11'.repeat(32),
      nonce: '0x' + '22'.repeat(32),
      exp: Math.floor(Date.now() / 1000) + 3600
    };

    it('should create and parse claim links correctly', () => {
      const link = createClaimLink(testMessage, testHmacKey, 'https://test.com');
      expect(link).toContain('https://test.com/claim?m=');
      expect(link).toContain('&mac=');

      const parsed = parseClaimLink(link);
      expect(parsed).toBeTruthy();
      expect(parsed!.message).toEqual(testMessage);
      expect(parsed!.mac).toBeTruthy();
    });

    it('should handle invalid URLs gracefully', () => {
      const invalid = parseClaimLink('invalid-url');
      expect(invalid).toBeNull();
    });

    it('should handle missing parameters', () => {
      const noParams = parseClaimLink('https://test.com/claim');
      expect(noParams).toBeNull();

      const missingMac = parseClaimLink('https://test.com/claim?m=test');
      expect(missingMac).toBeNull();
    });
  });

  describe('hexToUint8Array and uint8ArrayToHex', () => {
    it('should convert hex to bytes and back', () => {
      const hex = '0x123456789abcdef0'; // Even length
      const bytes = hexToUint8Array(hex);
      const backToHex = uint8ArrayToHex(bytes);

      expect(backToHex.toLowerCase()).toBe(hex.toLowerCase());
    });

    it('should handle hex without 0x prefix', () => {
      const hex = '123456789abcdef0'; // Even length
      const bytes = hexToUint8Array(hex);
      expect(bytes.length).toBe(8);
    });

    it('should throw error for invalid hex', () => {
      expect(() => hexToUint8Array('invalid')).toThrow();
      expect(() => hexToUint8Array('12g')).toThrow();
    });
  });

  describe('obscurePhone', () => {
    it('should obscure phone numbers', () => {
      const phone = '+1234567890';
      const obscured = obscurePhone(phone);

      expect(obscured).toMatch(/^\+123.*890$/);
      expect(obscured).toContain('*');
    });

    it('should handle short phones', () => {
      const short = '+123';
      expect(obscurePhone(short)).toBe(short);
    });
  });

  describe('generateNonce', () => {
    it('should generate nonces of correct length', () => {
      const nonce = generateNonce(32);
      expect(nonce).toHaveLength(32);
      expect(nonce).toBeInstanceOf(Uint8Array);
    });

    it('should generate different nonces', () => {
      const nonce1 = generateNonce(32);
      const nonce2 = generateNonce(32);
      expect(nonce1).not.toEqual(nonce2);
    });
  });

  describe('expiration utilities', () => {
    it('should calculate expiration times', () => {
      const exp = getExpirationTime(24); // 24 hours
      const now = Math.floor(Date.now() / 1000);

      expect(exp).toBeGreaterThan(now);
      expect(exp).toBeLessThanOrEqual(now + 24 * 3600 + 1);
    });

    it('should detect expired timestamps', () => {
      const past = Math.floor(Date.now() / 1000) - 3600; // 1 hour ago
      const future = Math.floor(Date.now() / 1000) + 3600; // 1 hour from now

      expect(isExpired(past)).toBe(true);
      expect(isExpired(future)).toBe(false);
    });
  });
});