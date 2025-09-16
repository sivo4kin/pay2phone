import { describe, it, expect } from 'vitest';
import { normalizeE164, formatPhoneForDisplay, isValidPhoneNumber, obscurePhoneNumber } from '../phone';

describe('phone', () => {
  describe('normalizeE164', () => {
    it('should normalize US phone numbers', () => {
      expect(normalizeE164('+12125551234')).toBe('+12125551234');
      expect(normalizeE164('(212) 555-1234', 'US')).toBe('+12125551234');
      expect(normalizeE164('212-555-1234', 'US')).toBe('+12125551234');
    });

    it('should handle international numbers', () => {
      expect(normalizeE164('+44 20 7946 0958')).toBe('+442079460958');
      expect(normalizeE164('+33 1 42 86 83 26')).toBe('+33142868326');
    });

    it('should throw error for invalid numbers', () => {
      expect(() => normalizeE164('invalid')).toThrow();
      expect(() => normalizeE164('123')).toThrow();
      expect(() => normalizeE164('')).toThrow();
    });

    it('should be deterministic', () => {
      const phone = '+12125551234';
      const normalized1 = normalizeE164(phone);
      const normalized2 = normalizeE164(phone);
      expect(normalized1).toBe(normalized2);
    });
  });

  describe('formatPhoneForDisplay', () => {
    it('should format numbers for display', () => {
      const result = formatPhoneForDisplay('+12125551234');
      expect(result).toContain('212');
      expect(result).toContain('555');
      expect(result).toContain('1234');
    });

    it('should handle invalid numbers gracefully', () => {
      const invalid = 'invalid-phone';
      expect(formatPhoneForDisplay(invalid)).toBe(invalid);
    });
  });

  describe('isValidPhoneNumber', () => {
    it('should validate correct phone numbers', () => {
      expect(isValidPhoneNumber('+12125551234')).toBe(true);
      expect(isValidPhoneNumber('+442079460958')).toBe(true);
    });

    it('should reject invalid phone numbers', () => {
      expect(isValidPhoneNumber('invalid')).toBe(false);
      expect(isValidPhoneNumber('123')).toBe(false);
      expect(isValidPhoneNumber('')).toBe(false);
    });
  });

  describe('obscurePhoneNumber', () => {
    it('should obscure middle digits', () => {
      const obscured = obscurePhoneNumber('+12125551234');
      expect(obscured).toMatch(/^\+121.*234$/);
      expect(obscured).toContain('*');
      expect(obscured.length).toBe('+12125551234'.length);
    });

    it('should handle short numbers', () => {
      const short = '+123';
      expect(obscurePhoneNumber(short)).toBe(short);
    });

    it('should preserve start and end', () => {
      const phone = '+121255512345678';
      const obscured = obscurePhoneNumber(phone);
      expect(obscured.startsWith('+121')).toBe(true);
      expect(obscured.endsWith('678')).toBe(true);
    });
  });
});