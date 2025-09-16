

# PayTo Phone - Contract-less ETH Transfer MVP Specification

## Requirements

Build a two-page webapp (Sender & Receiver) that:

- Derives a deterministic ETH address from (E.164 phone, long random share_sms, second factor (PIN or share_alt), nonce) using scrypt and secp256k1 rejection sampling.
- Sender computes the destination address client-side, funds it, and shares a claim link that contains only the SMS share + nonce (never the second factor).
- Receiver opens the link, enters phone and second factor, re-derives the private key locally, and the app immediately sweeps all ETH to a fresh local wallet (generated in-browser).
- Strong hardening: long tokens, memory-hard KDF, origin-bound links with HMAC, dual-channel optional.

No smart contracts. No backend required for core flow. Works on any EVM RPC.



## 1 Scope

- Deterministic derivation & address preview (sender).
- Secure claim & auto-sweep (receiver).
- Dual-factor anti-interception (PIN or second share).
- Optional "ack-then-fund" handshake to reduce mis-sends.
- Works on Ethereum L2 testnet/mainnet (configurable RPC).



## 2 User Journeys

### Sender (default)

1. Enter Receiver Phone (E.164) and choose Security Mode:
   - PIN (shared verbally) or
   - Split secret (second share via alt channel).

2. Click Generate Claim → app generates:
   - `nonce` (16–32B), `share_sms` (32B), and optionally `share_alt` (32B).
   - Derives destination address `addr_d`.

3. Ack-then-Fund (recommended): app shows QR/link to send to receiver before funding.
   - Once receiver clicks "I'm ready", app lights up Fund.

4. Sender sends ETH to `addr_d`.

5. App shows on-chain watch until claimed (detected when `addr_d` balance drops to zero after sweep).

### Receiver

1. Opens claim link (contains `share_sms` and `nonce`) on phone.
2. Enters/Confirms phone (E.164) and PIN or pastes second share.
3. App re-derives `privkey_d`, checks `addr_d` balance.
4. App auto-sweeps full balance from `addr_d` → fresh local wallet `addr_f` (generated in-browser).
5. Displays success with `txHash` & backup/export options for the fresh wallet.

---

## 3 Crypto Design

### 3.1 Inputs

- `phone_e164`: normalized phone, e.g. `+79995553322`.
- `share_sms` (32 bytes random) — sent in SMS link.
- `second factor`:
  - PIN (human phrase; hashed client-side), or
  - `share_alt` (32 bytes random) — sent via alt channel (Telegram/email/QR).
- `nonce` (16–32 bytes random) — per-transfer uniqueness.

### 3.2 Derivation

- KDF input:
  - If using PIN: `input = share_sms || SHA256(pin)`
  - If using split: `input = SHA256(share_sms || share_alt)`
- KDF salt: `salt = UTF8("payto-phone:v1:") || phone_e164 || nonce`
- KDF: scrypt with `N=2^15, r=8, p=1, dkLen=32` (tunable via UI).
- Private key: rejection sampling on secp256k1 (retry with `SHA256("rej" || x)` if 0 or ≥ n).
- Address: `keccak256(uncompressed_pubkey[1:])[12:]`.

### 3.3 Immediate Sweep

- On first successful derivation, webapp:
  - Generates fresh EOA `addr_f` (in-browser) and broadcasts:
    - `from = addr_d` (derived),
    - `to = addr_f`,
    - `value = balance(addr_d) - gas`.
  - Gas comes from the received ETH itself.
  - Block export of `privkey_d` by default; allow export only behind WebAuthn confirmation (optional).

---

## 4 Security Requirements

- Entropy: shares must be ≥128 bits. Block UI if shorter.
- Memory-hard KDF: scrypt as above (Argon2id optional later).
- Origin binding: claim link payload has `hmac = HMAC_SHA256(appSecret, phone_e164 || share_sms || nonce || mode)`.
  App refuses to proceed if HMAC invalid (optional if fully static; see section 6 for static HMAC).
- Short TTL: link shows TTL count-down (e.g. 72h). UI warns after TTL; still technically works (no on-chain TTL).
- Dual-channel: high-value mode enforces PIN or split secret.
- Immediate sweep: prevent lingering funds at deterministic address.
- No PII on-chain: nothing is written to chain except normal txs.
- E.164 normalization: use libphonenumber.
- Phishing: clearly display your domain; add TLS + HSTS; refuse if framed (CSP `frame-ancestors 'none'`).
- Device checks: warn if not HTTPS, or if in-app browsers known to inject JS.

---

## 5 Architecture

Pure static with no backend required:

- /sender page: derives address & composes link with HMAC (pre-generated "build secret"; see section 6).
- /claim page: verifies HMAC, re-derives key, sweeps.





## 6 Link Format & HMAC

#### Link (SMS):
`https://app.example.com/claim?m=<base64url(message)>&mac=<base64url(hmac)>`

#### Message (JSON, then base64url):

```json
{
  "v": 1,
  "mode": "pin" | "split",
  "phone_hint": "+799*****322",      // obscured for UX only
  "share_sms": "0x<64-hex>",
  "nonce": "0x<32-64-hex>",
  "exp": <unix epoch seconds>
}
```

#### HMAC

- `mac = HMAC_SHA256(HMAC_KEY, canonical_json(message))`
- Static build demo: agent may place a dev HMAC key in env (only for local/test).
- Prod: use server `/hmacSign` endpoint to sign messages; front-end never stores HMAC key.

---

## 7 Environment & Config

Required environment variables:

```
VITE_RPC_URL=https://sepolia.base.org
VITE_CHAIN_ID=84532
VITE_APP_DOMAIN=https://app.example.com
VITE_HMAC_KEY=dev-only-32-bytes-hex-for-testing
```

---

## 8 Core Libraries

- TypeScript + Vite + React.
- Crypto / KDF:
  - `scrypt-js` (scrypt),
  - `@noble/secp256k1`,
  - `@noble/hashes` (sha256, keccak),
  - `@scure/base` (base64url).
- Web3:
  - `ethers` v6.
- Phone:
  - `libphonenumber-js`.
- UI:
  - Tailwind (optional) for fast styling.

---

## 9 Key Implementation Notes

- Use `libphonenumber-js` for E.164 normalization (`parsePhoneNumberFromString`).
- Prefer `ethers` v6. Keep transactions simple (21000 gas transfers).
- Build KDF & derivation in a single, audited file. No surprises.
- Keep shares in memory only, never store in localStorage.
- Add a "tiny test send first" banner in UI.
- The current implementation already has proper HMAC-SHA256 in `src/lib/crypto.ts`.
- All crypto functions are implemented in `src/lib/derivation.ts` and `src/lib/crypto.ts`.
- Auto-sweep functionality is in `src/lib/sweep.ts`.

---

## 10 Pages (high level)

### `/sender`

- Fields: Phone (E.164), Mode (PIN / Split), PIN (if PIN mode), Chain (select), Amount helper (no on-chain send; just compute address).
- Actions:
  - Generate → produce `nonce`, `share_sms`, (and `share_alt`).
  - Show: destination Address QR, claim link (with HMAC), and second factor instructions (PIN text or copyable `share_alt`).
  - Optional Ack panel (poll `/ack/:id` if server exists).
  - Fund helper (copy address, open wallet deeplink).
  - Watch: show balance & sweep/claim status (via polling provider).

### `/claim`

- Parse `m` and `mac`, verify HMAC, check TTL.
- Ask user to:
  - Confirm phone (E.164),
  - Enter PIN or paste alt share.
- Derive deterministic wallet; show derived address & balance.
- Generate fresh wallet in-browser; auto-sweep (show progress, then tx hash).
- Present backup/export: show mnemonic or private key for fresh wallet (optional WebAuthn gate).

---

## 11 Acceptance Criteria

- Determinism: Same inputs produce the same address on sender & receiver.
- Security gates:
  - Reject weak shares (<128-bit).
  - HMAC check fails → claim flow blocked.
  - Only supports HTTPS origin set in `VITE_APP_DOMAIN`.
- Auto-sweep succeeds on testnet with funded deterministic address.
- No private key in SMS or link parameters besides `share_sms + nonce`.
- PIN mode & Split mode both functional.
- Ack-then-fund (if backend present) toggles funding availability post-ack.

---

## 12 Testing

- Unit (derivation):
  - Phone normalization (various formats → same E.164).
  - Determinism (vector tests).
  - Rejection sampling never outputs 0 or ≥ n.
  - Different PIN ⇒ different address.
  - Different nonce ⇒ different address.
- Integration:
  - Sender → claim link → Receiver → auto-sweep on Base Sepolia.
  - Invalid HMAC blocked.
  - Weak share blocked.
- Security checks:
  - CSP headers present, HSTS, frame busting.
  - Link tamper changes `mac` → blocked.

---

## 13 Deployment

- Frontend: Vercel/Netlify. Set env vars.
- Optional server: Fly.io/Render/Heroku (only for HMAC & ack).
- RPC: Infura/Alchemy (free tier for testnets).
- Chains: Default Base Sepolia; allow switching to Arbitrum Sepolia.

---

## 14 Roadmap (after MVP)

- WebAuthn passkeys to gate export & enable true wallet-less persistent accounts.
- Switch scrypt → Argon2id (WASM) for stronger memory hardness.
- Optional refund path: migrate to escrow contract (Option 2) with same UX.
- Add two-channel wizard for high-value sends (QR + SMS).
- AA smart wallet auto-deployment (ERC-4337) for gasless claims on L2.

---








