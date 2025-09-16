import { parsePhoneNumberFromString, CountryCode } from 'libphonenumber-js';

export function normalizeE164(phoneNumber: string, defaultCountry?: CountryCode): string {
  try {
    const parsed = parsePhoneNumberFromString(phoneNumber, defaultCountry);

    if (!parsed) {
      throw new Error('Invalid phone number format');
    }

    if (!parsed.isValid()) {
      throw new Error('Invalid phone number');
    }

    const e164 = parsed.format('E.164');

    if (!e164.startsWith('+')) {
      throw new Error('Failed to format as E.164');
    }

    return e164;
  } catch (error) {
    throw new Error(`Phone normalization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export function formatPhoneForDisplay(phoneNumber: string, defaultCountry?: CountryCode): string {
  try {
    const parsed = parsePhoneNumberFromString(phoneNumber, defaultCountry);

    if (!parsed) {
      return phoneNumber;
    }

    return parsed.formatInternational();
  } catch {
    return phoneNumber;
  }
}

export function isValidPhoneNumber(phoneNumber: string, defaultCountry?: CountryCode): boolean {
  try {
    const parsed = parsePhoneNumberFromString(phoneNumber, defaultCountry);
    return parsed ? parsed.isValid() : false;
  } catch {
    return false;
  }
}

export function getCountryCode(phoneNumber: string, defaultCountry?: CountryCode): string | undefined {
  try {
    const parsed = parsePhoneNumberFromString(phoneNumber, defaultCountry);
    return parsed?.country;
  } catch {
    return undefined;
  }
}

export function obscurePhoneNumber(phoneNumber: string): string {
  if (phoneNumber.length <= 7) {
    return phoneNumber;
  }

  const start = phoneNumber.slice(0, 4);
  const end = phoneNumber.slice(-3);
  const middle = '*'.repeat(Math.max(0, phoneNumber.length - 7));

  return start + middle + end;
}