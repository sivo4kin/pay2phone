# PayTo Phone

A secure, contract-less way to send ETH to phone numbers using deterministic key derivation.

## 🚀 Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Set up environment**
   ```bash
   cp .env.example .env
   # Edit .env with your settings
   ```

3. **Run development server**
   ```bash
   npm run dev
   ```

4. **Run tests**
   ```bash
   npm test
   ```

## 🔒 How It Works

### Security Model

- **Deterministic addresses**: Derived from `(phone, SMS_share, second_factor, nonce)` using scrypt KDF
- **Dual-factor protection**: PIN (verbal) or split secret (separate channel) prevents SMS interception
- **Immediate sweep**: Funds automatically move to fresh wallet on claim
- **HMAC protection**: Claim links are cryptographically signed
- **No smart contracts**: Pure client-side key derivation

### Flow

1. **Sender**: Generates deterministic address, funds it, shares claim link + second factor
2. **Receiver**: Opens link, enters phone + second factor, auto-sweeps to fresh wallet

## 🧪 Testing

The implementation includes comprehensive test coverage:

- **Unit tests**: Core cryptographic functions, phone utils, derivation logic
- **Integration tests**: Full end-to-end flows, security verification
- **Determinism tests**: Consistent results across runs

```bash
# Run all tests
npm test

# Run with UI
npm run test:ui

# Run specific test file
npm test derivation.test.ts
```

## ⚠️ Security Notice

This is **experimental software** for educational/testing purposes. Key considerations:

- Use only small amounts on testnets initially
- PIN/split-secret provides protection but isn't foolproof against sophisticated attacks
- Links expire but funds remain accessible with original parameters
- Private key security depends on scrypt parameters and entropy quality

## 🛠 Configuration

### Environment Variables

```bash
VITE_RPC_URL=https://sepolia.base.org      # RPC endpoint
VITE_CHAIN_ID=84532                        # Chain ID (Base Sepolia)
VITE_APP_DOMAIN=http://localhost:5173      # App domain for HMAC
VITE_HMAC_KEY=0x...                        # HMAC signing key (dev only)
```

### Network Support

Default: **Base Sepolia** (testnet)
- Low fees, fast confirmations
- Perfect for testing the flow
- Configurable via `VITE_RPC_URL` and `VITE_CHAIN_ID`

## 📋 Acceptance Criteria

- ✅ Deterministic address generation
- ✅ PIN and split-secret modes
- ✅ HMAC link protection
- ✅ Auto-sweep functionality
- ✅ Comprehensive test coverage
- ✅ Security validation (entropy, tampering)
- ✅ Phone number normalization (E.164)
- ✅ Expiration handling

## 🚧 Production Deployment

For production use:

1. **Use server-side HMAC**: Replace `VITE_HMAC_KEY` with `/hmacSign` endpoint
2. **Configure proper CSP**: Set `frame-ancestors 'none'` and HSTS
3. **Add rate limiting**: Prevent derivation spam
4. **Use stronger scrypt**: Consider increasing N parameter
5. **Add WebAuthn**: Gate sensitive operations with biometrics

## 📄 License

MIT - See spec.md for full implementation details.