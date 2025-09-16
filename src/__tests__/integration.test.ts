import { describe, it, expect } from 'vitest';
import { deriveDeterministic, generateRandomBytes, hashPin } from '../lib/derivation';
import { createClaimLink, parseClaimLink, hmacVerify, ClaimMessage, getExpirationTime } from '../lib/crypto';
import { normalizeE164 } from '../lib/phone';

describe('Integration Tests', () => {
  const testHmacKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  describe('Full PIN mode flow', () => {
    it('should complete end-to-end PIN mode flow', async () => {
      // Sender side
      const phoneRaw = '+12125551234';
      const pin = 'mysecret123';
      const normalizedPhone = normalizeE164(phoneRaw);

      // Generate random values (normally done by sender)
      const nonce = generateRandomBytes(32);
      const shareSms = generateRandomBytes(32);
      const hashedPin = hashPin(pin);

      // Derive address (sender)
      const senderResult = await deriveDeterministic(
        normalizedPhone,
        'pin',
        shareSms,
        hashedPin,
        nonce
      );

      // Create claim message
      const message: ClaimMessage = {
        v: 1,
        mode: 'pin',
        phone_hint: '+212****234',
        share_sms: '0x' + Array.from(shareSms).map(b => b.toString(16).padStart(2, '0')).join(''),
        nonce: '0x' + Array.from(nonce).map(b => b.toString(16).padStart(2, '0')).join(''),
        exp: getExpirationTime(72)
      };

      // Create claim link
      const claimLink = createClaimLink(message, testHmacKey, 'https://test.com');

      // Receiver side
      const parsed = parseClaimLink(claimLink);
      expect(parsed).toBeTruthy();

      // Verify HMAC
      const messageStr = JSON.stringify(parsed!.message);
      const isValid = await hmacVerify(testHmacKey, messageStr, parsed!.mac);
      expect(isValid).toBe(true);

      // Convert hex strings back to bytes (receiver side)
      const receiverShareSms = new Uint8Array(
        parsed!.message.share_sms.replace(/^0x/, '').match(/.{2}/g)?.map(byte => parseInt(byte, 16)) || []
      );
      const receiverNonce = new Uint8Array(
        parsed!.message.nonce.replace(/^0x/, '').match(/.{2}/g)?.map(byte => parseInt(byte, 16)) || []
      );

      // Re-derive address (receiver)
      const receiverResult = await deriveDeterministic(
        normalizedPhone,
        'pin',
        receiverShareSms,
        hashedPin, // PIN provided by receiver
        receiverNonce
      );

      // Verify both sides derived same address
      expect(receiverResult.address).toBe(senderResult.address);
      expect(receiverResult.privateKey).toEqual(senderResult.privateKey);
    });
  });

  describe('Full split mode flow', () => {
    it('should complete end-to-end split mode flow', async () => {
      // Sender side
      const phoneRaw = '+44 20 7946 0958';
      const normalizedPhone = normalizeE164(phoneRaw);

      // Generate random values
      const nonce = generateRandomBytes(32);
      const shareSms = generateRandomBytes(32);
      const shareAlt = generateRandomBytes(32);

      // Derive address (sender)
      const senderResult = await deriveDeterministic(
        normalizedPhone,
        'split',
        shareSms,
        shareAlt,
        nonce
      );

      // Create claim message
      const message: ClaimMessage = {
        v: 1,
        mode: 'split',
        phone_hint: '+44 ****0958',
        share_sms: '0x' + Array.from(shareSms).map(b => b.toString(16).padStart(2, '0')).join(''),
        nonce: '0x' + Array.from(nonce).map(b => b.toString(16).padStart(2, '0')).join(''),
        exp: getExpirationTime(24)
      };

      // Create claim link
      const claimLink = createClaimLink(message, testHmacKey);

      // Receiver side
      const parsed = parseClaimLink(claimLink);
      expect(parsed).toBeTruthy();

      // Verify HMAC
      const messageStr = JSON.stringify(parsed!.message);
      const isValid = await hmacVerify(testHmacKey, messageStr, parsed!.mac);
      expect(isValid).toBe(true);

      // Convert hex strings back to bytes (receiver side)
      const receiverShareSms = new Uint8Array(
        parsed!.message.share_sms.replace(/^0x/, '').match(/.{2}/g)?.map(byte => parseInt(byte, 16)) || []
      );
      const receiverNonce = new Uint8Array(
        parsed!.message.nonce.replace(/^0x/, '').match(/.{2}/g)?.map(byte => parseInt(byte, 16)) || []
      );

      // Re-derive address (receiver with alt share)
      const receiverResult = await deriveDeterministic(
        normalizedPhone,
        'split',
        receiverShareSms,
        shareAlt, // Alt share provided through different channel
        receiverNonce
      );

      // Verify both sides derived same address
      expect(receiverResult.address).toBe(senderResult.address);
      expect(receiverResult.privateKey).toEqual(senderResult.privateKey);
    });
  });

  describe('Security tests', () => {
    it('should reject tampered claim links', async () => {
      const phoneRaw = '+12125551234';
      const normalizedPhone = normalizeE164(phoneRaw);

      const nonce = generateRandomBytes(32);
      const shareSms = generateRandomBytes(32);
      const hashedPin = hashPin('test123');

      const message: ClaimMessage = {
        v: 1,
        mode: 'pin',
        phone_hint: '+212****234',
        share_sms: '0x' + Array.from(shareSms).map(b => b.toString(16).padStart(2, '0')).join(''),
        nonce: '0x' + Array.from(nonce).map(b => b.toString(16).padStart(2, '0')).join(''),
        exp: getExpirationTime(72)
      };

      const claimLink = createClaimLink(message, testHmacKey);

      // Parse the original link to get the message and MAC
      const originalParsed = parseClaimLink(claimLink);
      expect(originalParsed).toBeTruthy();
      
      // Create a tampered message by modifying the share_sms
      const tamperedMessage: ClaimMessage = {
        ...originalParsed!.message,
        share_sms: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef'
      };
      
      // Try to verify the tampered message with the original MAC
      const tamperedMessageStr = JSON.stringify(tamperedMessage);
      const isValid = await hmacVerify(testHmacKey, tamperedMessageStr, originalParsed!.mac);
      expect(isValid).toBe(false);
    });

    it('should produce different addresses for different entropy', async () => {
      const phone = '+12125551234';
      const pin = 'test123';
      const hashedPin = hashPin(pin);

      const nonce1 = generateRandomBytes(32);
      const shareSms1 = generateRandomBytes(32);

      const nonce2 = generateRandomBytes(32);
      const shareSms2 = generateRandomBytes(32);

      const result1 = await deriveDeterministic(phone, 'pin', shareSms1, hashedPin, nonce1);
      const result2 = await deriveDeterministic(phone, 'pin', shareSms2, hashedPin, nonce2);

      expect(result1.address).not.toBe(result2.address);
    });

    it('should enforce minimum entropy requirements', async () => {
      const phone = '+12125551234';
      const hashedPin = hashPin('test123');
      const nonce = generateRandomBytes(32);

      // Weak SMS share (too short)
      const weakShare = generateRandomBytes(8);

      await expect(
        deriveDeterministic(phone, 'pin', weakShare, hashedPin, nonce)
      ).rejects.toThrow('SMS share must be at least 16 bytes');
    });
  });

  describe('Determinism tests', () => {
    it('should be deterministic across different implementations', async () => {
      // This test ensures that the same inputs always produce the same output
      // regardless of when/how the derivation is called

      const testCases = [
        {
          phone: '+12125551234',
          mode: 'pin' as const,
          pin: 'test123',
          shareSms: new Uint8Array(32).fill(1),
          nonce: new Uint8Array(32).fill(2)
        },
        {
          phone: '+44 20 7946 0958',
          mode: 'split' as const,
          shareAlt: new Uint8Array(32).fill(3),
          shareSms: new Uint8Array(32).fill(4),
          nonce: new Uint8Array(32).fill(5)
        }
      ];

      for (const testCase of testCases) {
        const normalizedPhone = normalizeE164(testCase.phone);

        let secondFactor: Uint8Array;
        if (testCase.mode === 'pin') {
          secondFactor = hashPin(testCase.pin);
        } else {
          secondFactor = testCase.shareAlt;
        }

        // Run derivation multiple times
        const results = await Promise.all([
          deriveDeterministic(normalizedPhone, testCase.mode, testCase.shareSms, secondFactor, testCase.nonce),
          deriveDeterministic(normalizedPhone, testCase.mode, testCase.shareSms, secondFactor, testCase.nonce),
          deriveDeterministic(normalizedPhone, testCase.mode, testCase.shareSms, secondFactor, testCase.nonce)
        ]);

        // All results should be identical
        for (let i = 1; i < results.length; i++) {
          expect(results[i].address).toBe(results[0].address);
          expect(results[i].privateKey).toEqual(results[0].privateKey);
        }
      }
    });
  });
});