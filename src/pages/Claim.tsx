import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { parseClaimLink, hmacVerify, isExpired } from '../lib/crypto';
import { normalizeE164, formatPhoneForDisplay, isValidPhoneNumber } from '../lib/phone';
import { deriveDeterministic, hashPin } from '../lib/derivation';
import { autoSweep, getBalance, generateFreshWallet } from '../lib/sweep';
import { BalanceWatcher } from '../components/BalanceWatcher';
import { CopyField } from '../components/CopyField';

type ClaimStep = 'verify' | 'input' | 'sweep' | 'complete' | 'error';

interface ParsedClaim {
  phone_hint: string;
  mode: 'pin' | 'split';
  share_sms: string;
  nonce: string;
  exp: number;
}

interface SweepResult {
  txHash: string;
  freshWallet: {
    address: string;
    privateKey: string;
    mnemonic: string;
  };
  amountSwept: string;
}

export function Claim() {
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState<ClaimStep>('verify');
  const [parsedClaim, setParsedClaim] = useState<ParsedClaim | null>(null);
  const [phone, setPhone] = useState('');
  const [secondFactor, setSecondFactor] = useState('');
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [sweepResult, setSweepResult] = useState<SweepResult | null>(null);
  const [derivedAddress, setDerivedAddress] = useState('');

  const rpcUrl = import.meta.env.VITE_RPC_URL || 'https://sepolia.base.org';
  const hmacKey = import.meta.env.VITE_HMAC_KEY;

  useEffect(() => {
    const verifyLink = async () => {
      try {
        const m = searchParams.get('m');
        const mac = searchParams.get('mac');

        if (!m || !mac) {
          throw new Error('Invalid claim link: missing parameters');
        }

        if (!hmacKey) {
          throw new Error('HMAC key not configured');
        }

        const parsed = parseClaimLink(window.location.href);
        if (!parsed) {
          throw new Error('Failed to parse claim link');
        }

        const { message } = parsed;

        // Verify HMAC
        const messageStr = JSON.stringify(message);
        const isValid = await hmacVerify(hmacKey, messageStr, mac);
        if (!isValid) {
          throw new Error('Invalid claim link: HMAC verification failed');
        }

        // Check expiration
        if (isExpired(message.exp)) {
          throw new Error('Claim link has expired');
        }

        setParsedClaim({
          phone_hint: message.phone_hint,
          mode: message.mode,
          share_sms: message.share_sms,
          nonce: message.nonce,
          exp: message.exp,
        });

        setStep('input');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Verification failed');
        setStep('error');
      }
    };

    verifyLink();
  }, [searchParams, hmacKey]);

  const handleClaim = async () => {
    if (!parsedClaim) return;

    setError('');
    setProcessing(true);

    try {
      // Validate inputs
      if (!phone.trim()) {
        throw new Error('Phone number is required');
      }

      if (!secondFactor.trim()) {
        throw new Error(parsedClaim.mode === 'pin' ? 'PIN is required' : 'Alt share is required');
      }

      const normalizedPhone = normalizeE164(phone.trim());

      // Convert hex strings back to bytes
      const shareSms = new Uint8Array(
        parsedClaim.share_sms.replace(/^0x/, '').match(/.{2}/g)?.map(byte => parseInt(byte, 16)) || []
      );
      const nonce = new Uint8Array(
        parsedClaim.nonce.replace(/^0x/, '').match(/.{2}/g)?.map(byte => parseInt(byte, 16)) || []
      );

      // Prepare second factor
      let secondFactorBytes: Uint8Array;
      if (parsedClaim.mode === 'pin') {
        secondFactorBytes = hashPin(secondFactor.trim());
      } else {
        const cleanHex = secondFactor.trim().replace(/^0x/, '');
        secondFactorBytes = new Uint8Array(
          cleanHex.match(/.{2}/g)?.map(byte => parseInt(byte, 16)) || []
        );
      }

      // Derive the deterministic wallet
      const { privateKey, address } = await deriveDeterministic(
        normalizedPhone,
        parsedClaim.mode,
        shareSms,
        secondFactorBytes,
        nonce
      );

      setDerivedAddress(address);

      // Check if there are funds to sweep
      const balance = await getBalance(rpcUrl, address);
      const balanceNum = parseFloat(balance);

      if (balanceNum <= 0.001) { // Need at least some ETH for gas
        throw new Error(`Insufficient balance to claim. Address ${address} has ${balance} ETH`);
      }

      // Generate fresh wallet
      const freshWallet = generateFreshWallet();

      // Perform the sweep
      setStep('sweep');
      const sweepTx = await autoSweep(rpcUrl, privateKey, freshWallet.address);

      setSweepResult({
        txHash: sweepTx.txHash,
        freshWallet,
        amountSwept: sweepTx.amountSwept,
      });

      setStep('complete');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Claim failed');
      setStep('error');
    } finally {
      setProcessing(false);
    }
  };

  const renderVerifyStep = () => (
    <div className="flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      <span className="ml-2">Verifying claim link...</span>
    </div>
  );

  const renderInputStep = () => {
    if (!parsedClaim) return null;

    const timeLeft = parsedClaim.exp - Math.floor(Date.now() / 1000);
    const hoursLeft = Math.floor(timeLeft / 3600);
    const minutesLeft = Math.floor((timeLeft % 3600) / 60);

    return (
      <div className="space-y-4">
        <div className="bg-blue-50 border border-blue-300 text-blue-700 px-3 py-2 rounded">
          📱 Claim for {parsedClaim.phone_hint} ({parsedClaim.mode} mode)
        </div>

        {hoursLeft > 0 && (
          <div className="bg-yellow-50 border border-yellow-300 text-yellow-700 px-3 py-2 rounded text-sm">
            ⏰ Expires in {hoursLeft}h {minutesLeft}m
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Your Phone Number
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={parsedClaim.phone_hint}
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
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {parsedClaim.mode === 'pin' ? 'PIN' : 'Alt Share'}
          </label>
          <input
            type={parsedClaim.mode === 'pin' ? 'text' : 'password'}
            value={secondFactor}
            onChange={(e) => setSecondFactor(e.target.value)}
            placeholder={parsedClaim.mode === 'pin' ? 'Enter PIN' : 'Paste alt share (0x...)'}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="text-xs text-gray-500 mt-1">
            {parsedClaim.mode === 'pin'
              ? 'Enter the PIN shared with you by the sender'
              : 'Paste the alternate share sent through another channel'
            }
          </p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-300 text-red-700 px-3 py-2 rounded">
            {error}
          </div>
        )}

        <button
          onClick={handleClaim}
          disabled={processing || !isValidPhoneNumber(phone) || !secondFactor.trim()}
          className="w-full bg-green-600 text-white py-2 px-4 rounded-md hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {processing ? 'Processing...' : 'Claim Funds'}
        </button>
      </div>
    );
  };

  const renderSweepStep = () => (
    <div className="space-y-4">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600 mx-auto mb-2"></div>
        <p>Sweeping funds to your new wallet...</p>
      </div>

      {derivedAddress && (
        <div>
          <h3 className="font-medium text-gray-900 mb-2">Source Address</h3>
          <CopyField
            label="Derived Address"
            value={derivedAddress}
            truncate
          />
          <div className="mt-2">
            <BalanceWatcher
              address={derivedAddress}
              rpcUrl={rpcUrl}
            />
          </div>
        </div>
      )}
    </div>
  );

  const renderCompleteStep = () => {
    if (!sweepResult) return null;

    return (
      <div className="space-y-6">
        <div className="bg-green-50 border border-green-300 text-green-700 px-3 py-2 rounded text-center">
          🎉 Successfully claimed {sweepResult.amountSwept} ETH!
        </div>

        <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
          <h3 className="text-lg font-semibold text-gray-900">Transaction Details</h3>
          <CopyField
            label="Transaction Hash"
            value={sweepResult.txHash}
            truncate
          />
        </div>

        <div className="bg-white rounded-xl shadow-lg p-6 space-y-4">
          <h3 className="text-lg font-semibold text-gray-900">Your New Wallet</h3>
          <CopyField
            label="Wallet Address"
            value={sweepResult.freshWallet.address}
            truncate
          />
          <div className="mt-2">
            <BalanceWatcher
              address={sweepResult.freshWallet.address}
              rpcUrl={rpcUrl}
            />
          </div>
        </div>

        <div className="bg-yellow-50 border border-yellow-300 p-4 rounded">
          <h4 className="font-medium text-yellow-800 mb-2">⚠ Important: Backup Your Wallet</h4>
          <p className="text-sm text-yellow-700 mb-3">
            Save your private key or mnemonic phrase to access your funds later.
          </p>
          <details>
            <summary className="text-sm text-yellow-800 cursor-pointer hover:text-yellow-900">
              Show wallet backup options
            </summary>
            <div className="mt-3 space-y-2">
              <CopyField
                label="Private Key"
                value={sweepResult.freshWallet.privateKey}
              />
              {sweepResult.freshWallet.mnemonic && (
                <CopyField
                  label="Mnemonic Phrase"
                  value={sweepResult.freshWallet.mnemonic}
                />
              )}
            </div>
          </details>
        </div>
      </div>
    );
  };

  const renderErrorStep = () => (
    <div className="bg-red-50 border border-red-300 text-red-700 px-4 py-3 rounded">
      <h3 className="font-medium mb-2">❌ Claim Failed</h3>
      <p className="text-sm">{error}</p>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-gray-900">PayTo Phone - Claim</h1>
        <p className="text-gray-600 mt-2">Claim your ETH securely</p>
      </div>

      <div className="bg-white rounded-xl shadow-lg p-6">
        {step === 'verify' && renderVerifyStep()}
        {step === 'input' && renderInputStep()}
        {step === 'sweep' && renderSweepStep()}
        {step === 'complete' && renderCompleteStep()}
        {step === 'error' && renderErrorStep()}
      </div>
    </div>
  );
}