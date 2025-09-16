import { describe, it, expect } from 'vitest';
import { deriveDeterministic, generateRandomBytes, hashPin } from '../derivation';
import { normalizeE164 } from '../phone';

describe('derivation', () => {
  describe('deriveDeterministic', () => {
    const testPhone = '+12125551234';
    const testNonce = new Uint8Array(32);
    testNonce.fill(1); // Fill with 1s for deterministic testing

    it('should derive the same address for identical inputs', async () => {
      const shareSms = new Uint8Array(32);
      shareSms.fill(2);

      const pin = 'test123';
      const hashedPin = hashPin(pin);

      const result1 = await deriveDeterministic(
        testPhone,
        'pin',
        shareSms,
        hashedPin,
        testNonce
      );

      const result2 = await deriveDeterministic(
        testPhone,
        'pin',
        shareSms,
        hashedPin,
        testNonce
      );

      expect(result1.address).toBe(result2.address);
      expect(result1.privateKey).toEqual(result2.privateKey);
    });

    it('should derive different addresses for different phones', async () => {
      const shareSms = new Uint8Array(32);
      shareSms.fill(2);

      const pin = 'test123';
      const hashedPin = hashPin(pin);

      const result1 = await deriveDeterministic(
        '+12125551234',
        'pin',
        shareSms,
        hashedPin,
        testNonce
      );

      const result2 = await deriveDeterministic(
        '+13105551234',
        'pin',
        shareSms,
        hashedPin,
        testNonce
      );

      expect(result1.address).not.toBe(result2.address);
    });

    it('should derive different addresses for different PINs', async () => {
      const shareSms = new Uint8Array(32);
      shareSms.fill(2);

      const result1 = await deriveDeterministic(
        testPhone,
        'pin',
        shareSms,
        hashPin('pin1'),
        testNonce
      );

      const result2 = await deriveDeterministic(
        testPhone,
        'pin',
        shareSms,
        hashPin('pin2'),
        testNonce
      );

      expect(result1.address).not.toBe(result2.address);
    });

    it('should derive different addresses for different nonces', async () => {
      const shareSms = new Uint8Array(32);
      shareSms.fill(2);

      const hashedPin = hashPin('test123');

      const nonce1 = new Uint8Array(32);
      nonce1.fill(1);

      const nonce2 = new Uint8Array(32);
      nonce2.fill(3);

      const result1 = await deriveDeterministic(
        testPhone,
        'pin',
        shareSms,
        hashedPin,
        nonce1
      );

      const result2 = await deriveDeterministic(
        testPhone,
        'pin',
        shareSms,
        hashedPin,
        nonce2
      );

      expect(result1.address).not.toBe(result2.address);
    });

    it('should work with split mode', async () => {
      const shareSms = new Uint8Array(32);
      shareSms.fill(2);

      const shareAlt = new Uint8Array(32);
      shareAlt.fill(3);

      const result = await deriveDeterministic(
        testPhone,
        'split',
        shareSms,
        shareAlt,
        testNonce
      );

      expect(result.address).toMatch(/^0x[0-9a-f]{40}$/);
      expect(result.privateKey).toHaveLength(32);
    });

    it('should produce different results for pin vs split mode with same inputs', async () => {
      const shareSms = new Uint8Array(32);
      shareSms.fill(2);

      const factor = new Uint8Array(32);
      factor.fill(4);

      const pinResult = await deriveDeterministic(
        testPhone,
        'pin',
        shareSms,
        factor,
        testNonce
      );

      const splitResult = await deriveDeterministic(
        testPhone,
        'split',
        shareSms,
        factor,
        testNonce
      );

      expect(pinResult.address).not.toBe(splitResult.address);
    });

    it('should throw error for insufficient entropy', async () => {
      const weakShare = new Uint8Array(8); // Too short
      const strongFactor = new Uint8Array(32);
      strongFactor.fill(1);

      await expect(
        deriveDeterministic(testPhone, 'pin', weakShare, strongFactor, testNonce)
      ).rejects.toThrow('SMS share must be at least 16 bytes');
    });

    it('should produce valid Ethereum addresses', async () => {
      const shareSms = new Uint8Array(32);
      shareSms.fill(2);

      const hashedPin = hashPin('test123');

      const result = await deriveDeterministic(
        testPhone,
        'pin',
        shareSms,
        hashedPin,
        testNonce
      );

      // Should be a valid Ethereum address format
      expect(result.address).toMatch(/^0x[0-9a-f]{40}$/);
      // Should be lowercase
      expect(result.address).toBe(result.address.toLowerCase());
    });
  });

  describe('generateRandomBytes', () => {
    it('should generate bytes of correct length', () => {
      const bytes = generateRandomBytes(32);
      expect(bytes).toHaveLength(32);
      expect(bytes).toBeInstanceOf(Uint8Array);
    });

    it('should generate different values on subsequent calls', () => {
      const bytes1 = generateRandomBytes(32);
      const bytes2 = generateRandomBytes(32);

      // Very unlikely to be identical for 32 random bytes
      expect(bytes1).not.toEqual(bytes2);
    });
  });

  describe('hashPin', () => {
    it('should hash PIN consistently', () => {
      const pin = 'mypin123';
      const hash1 = hashPin(pin);
      const hash2 = hashPin(pin);

      expect(hash1).toEqual(hash2);
      expect(hash1).toHaveLength(32); // SHA256 output length
    });

    it('should produce different hashes for different PINs', () => {
      const hash1 = hashPin('pin1');
      const hash2 = hashPin('pin2');

      expect(hash1).not.toEqual(hash2);
    });

    it('should handle empty PIN', () => {
      const hash = hashPin('');
      expect(hash).toHaveLength(32);
    });
  });
});