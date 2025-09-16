import { useState } from 'react';
import { normalizeE164, formatPhoneForDisplay, isValidPhoneNumber, obscurePhoneNumber } from '../lib/phone';
import { deriveDeterministic, generateRandomBytes, hashPin } from '../lib/derivation';
import { createClaimLink, ClaimMessage, getExpirationTime } from '../lib/crypto';
import { QRDisplay } from '../components/QRDisplay';
import { CopyField } from '../components/CopyField';
import { BalanceWatcher } from '../components/BalanceWatcher';

type SecurityMode = 'pin' | 'split';

interface GeneratedClaim {
  address: string;
  claimLink: string;
  secondFactor: string;
  secondFactorType: SecurityMode;
  nonce: string;
  shareSms: string;
}

export function Sender() {
  const [phone, setPhone] = useState('');
  const [securityMode, setSecurityMode] = useState<SecurityMode>('pin');
  const [pin, setPin] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generatedClaim, setGeneratedClaim] = useState<GeneratedClaim | null>(null);
  const [error, setError] = useState('');

  const rpcUrl = import.meta.env.VITE_RPC_URL || 'https://sepolia.base.org';
  const hmacKey = import.meta.env.VITE_HMAC_KEY;

  const handleGenerate = async () => {
    setError('');
    setGenerating(true);

    try {
      // Validate inputs
      if (!phone.trim()) {
        throw new Error('Phone number is required');
      }

      if (securityMode === 'pin' && (!pin.trim() || pin.length < 4)) {
        throw new Error('PIN must be at least 4 characters');
      }

      if (!hmacKey) {
        throw new Error('HMAC key not configured');
      }

      // Normalize phone number
      const normalizedPhone = normalizeE164(phone.trim());

      // Generate random values
      const nonce = generateRandomBytes(32);
      const shareSms = generateRandomBytes(32);
      const shareAlt = securityMode === 'split' ? generateRandomBytes(32) : new Uint8Array(0);

      // Prepare second factor
      let secondFactor: Uint8Array;
      let secondFactorDisplay: string;

      if (securityMode === 'pin') {
        secondFactor = hashPin(pin);
        secondFactorDisplay = `PIN: ${pin}`;
      } else {
        secondFactor = shareAlt;
        secondFactorDisplay = `Share: 0x${Array.from(shareAlt).map(b => b.toString(16).padStart(2, '0')).join('')}`;
      }

      // Derive deterministic address
      const { address } = await deriveDeterministic(
        normalizedPhone,
        securityMode,
        shareSms,
        secondFactor,
        nonce
      );

      // Create claim message
      const message: ClaimMessage = {
        v: 1,
        mode: securityMode,
        phone_hint: obscurePhoneNumber(normalizedPhone),
        share_sms: '0x' + Array.from(shareSms).map(b => b.toString(16).padStart(2, '0')).join(''),
        nonce: '0x' + Array.from(nonce).map(b => b.toString(16).padStart(2, '0')).join(''),
        exp: getExpirationTime(72), // 72 hours
      };

      // Create claim link
      const claimLink = createClaimLink(message, hmacKey);

      setGeneratedClaim({
        address,
        claimLink,
        secondFactor: secondFactorDisplay,
        secondFactorType: securityMode,
        nonce: message.nonce,
        shareSms: message.share_sms,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleReset = () => {
    setGeneratedClaim(null);
    setPhone('');
    setPin('');
    setError('');
  };

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-gray-900">PayTo Phone - Send</h1>
        <p className="text-gray-600 mt-2">Send ETH to a phone number securely</p>
      </div>

      {!generatedClaim ? (
        <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Recipient Phone Number
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1234567890"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {phone && (
              <p className="text-xs text-gray-500 mt-1">
                {isValidPhoneNumber(phone) ? (
                  <>✓ {formatPhoneForDisplay(phone)}</>
                ) : (
                  <>⚠ Invalid phone format</>
                )}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Security Mode
            </label>
            <div className="space-y-2">
              <label className="flex items-center">
                <input
                  type="radio"
                  value="pin"
                  checked={securityMode === 'pin'}
                  onChange={(e) => setSecurityMode(e.target.value as SecurityMode)}
                  className="mr-2"
                />
                <span className="text-sm">PIN Mode (share verbally)</span>
              </label>
              <label className="flex items-center">
                <input
                  type="radio"
                  value="split"
                  checked={securityMode === 'split'}
                  onChange={(e) => setSecurityMode(e.target.value as SecurityMode)}
                  className="mr-2"
                />
                <span className="text-sm">Split Secret (second channel)</span>
              </label>
            </div>
          </div>

          {securityMode === 'pin' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                PIN (to share verbally)
              </label>
              <input
                type="text"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Enter a memorable PIN"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-xs text-gray-500 mt-1">
                Minimum 4 characters. Share this PIN with the recipient separately.
              </p>
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-300 text-red-700 px-3 py-2 rounded">
              {error}
            </div>
          )}

          <button
            onClick={handleGenerate}
            disabled={generating || !isValidPhoneNumber(phone) || (securityMode === 'pin' && pin.length < 4)}
            className="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {generating ? 'Generating...' : 'Generate Claim'}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-green-50 border border-green-300 text-green-700 px-3 py-2 rounded">
            ✓ Claim generated successfully! Follow the steps below.
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
            <h2 className="text-xl font-semibold text-gray-900">Step 1: Destination Address</h2>
            <CopyField
              label="ETH Address (send funds here)"
              value={generatedClaim.address}
              truncate
            />
            <div className="flex justify-center">
              <QRDisplay value={generatedClaim.address} size={160} />
            </div>
            <div className="text-center">
              <BalanceWatcher
                address={generatedClaim.address}
                rpcUrl={rpcUrl}
              />
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
            <h2 className="text-xl font-semibold text-gray-900">Step 2: Send Claim Link</h2>
            <CopyField
              label="Claim Link (send via SMS)"
              value={generatedClaim.claimLink}
            />
            <div className="flex justify-center">
              <QRDisplay value={generatedClaim.claimLink} size={160} />
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
            <h2 className="text-xl font-semibold text-gray-900">Step 3: Share Second Factor</h2>
            <CopyField
              label={generatedClaim.secondFactorType === 'pin' ? 'PIN (share verbally)' : 'Alt Share (send separately)'}
              value={generatedClaim.secondFactor}
            />
            <div className="bg-yellow-50 border border-yellow-300 text-yellow-800 px-3 py-2 rounded text-sm">
              {generatedClaim.secondFactorType === 'pin'
                ? '⚠ Share this PIN verbally or through a secure channel, NOT via SMS'
                : '⚠ Send this share through a different channel (email, telegram, etc.)'
              }
            </div>
          </div>

          <div className="flex space-x-3">
            <button
              onClick={handleReset}
              className="flex-1 bg-gray-600 text-white py-2 px-4 rounded-md hover:bg-gray-700"
            >
              Create Another
            </button>
          </div>
        </div>
      )}
    </div>
  );
}