Awesome — here’s a crisp, build-ready **MVP spec** your code agent can execute to ship the **contract-less, interception-hardened “send ETH to phone number”** flow (Option 1, polished). It’s designed to be **backend-optional**, deployable as a static webapp, and safe enough for low–moderate value transfers.

---

# MVP SPEC — “PayTo Phone” (Contract-less, Hardened)

## 0) TL;DR (for the agent)

Build a two-page webapp (Sender & Receiver) that:

* **Derives a deterministic ETH address** from `(E.164 phone, long random share_sms, second factor (PIN or share_alt), nonce)` using **scrypt** and **secp256k1 rejection sampling**.
* **Sender** computes the destination address client-side, **funds it**, and shares a **claim link** that contains only the **SMS share** + **nonce** (never the second factor).
* **Receiver** opens the link, enters **phone** and **second factor**, re-derives the **private key** locally, and the app **immediately sweeps** all ETH to a **fresh local wallet** (generated in-browser).
* Strong hardening: long tokens, memory-hard KDF, origin-bound links with HMAC, dual-channel optional.

No smart contracts. No backend required for core flow. Works on any EVM RPC (pref: L2).

---

## 1) Scope & Non-Goals

**In-scope**

* Deterministic derivation & address preview (sender).
* Secure claim & auto-sweep (receiver).
* Dual-factor anti-interception (PIN or second share).
* Optional “ack-then-fund” handshake to reduce mis-sends.
* Works on Ethereum L2 testnet/mainnet (configurable RPC).

**Out-of-scope (MVP)**

* Refunds / time-locks (no contracts).
* Telco integrations.
* Custody/KYC flows.
* Fiat on/off-ramp.

---

## 2) User Journeys

### Sender (default)

1. Enter **Receiver Phone** (E.164) and choose **Security Mode**:

   * **PIN** (shared verbally) **or**
   * **Split secret** (second share via alt channel).
2. Click **Generate Claim** → app generates:

   * `nonce` (16–32B), `share_sms` (32B), and optionally `share_alt` (32B).
   * Derives **destination address** `addr_d`.
3. **Ack-then-Fund** (recommended): app shows QR/link to send to receiver **before funding**.

   * Once receiver clicks “I’m ready”, app lights up **Fund**.
4. Sender sends **ETH** to `addr_d`.
5. App shows **on-chain watch** until **claimed** (detected when `addr_d` balance drops to zero after sweep).

### Receiver

1. Opens **claim link** (contains `share_sms` and `nonce`) on phone.
2. Enters/Confirms **phone** (E.164) and **PIN** *or* pastes **second share**.
3. App re-derives **privkey\_d**, checks `addr_d` balance.
4. App **auto-sweeps** full balance from `addr_d` → **fresh local wallet** `addr_f` (generated in-browser).
5. Displays success with `txHash` & **backup/export options** for the fresh wallet.

---

## 3) Crypto Design

### 3.1 Inputs

* `phone_e164`: normalized phone, e.g. `+79995553322`.
* `share_sms` (32 bytes random) — sent in SMS link.
* `second factor`:

  * **PIN** (human phrase; hashed client-side), **or**
  * `share_alt` (32 bytes random) — sent via alt channel (Telegram/email/QR).
* `nonce` (16–32 bytes random) — per-transfer uniqueness.

### 3.2 Derivation

* **KDF input**:

  * If using PIN: `input = share_sms || SHA256(pin)`
  * If using split: `input = SHA256(share_sms || share_alt)`
* **KDF salt**: `salt = UTF8("payto-phone:v1:") || phone_e164 || nonce`
* **KDF**: **scrypt** with `N=2^15, r=8, p=1, dkLen=32` (tunable via UI).
* **Private key**: rejection sampling on secp256k1 (retry with `SHA256("rej" || x)` if 0 or ≥ n).
* **Address**: `keccak256(uncompressed_pubkey[1:])[12:]`.

### 3.3 Immediate Sweep

* On first successful derivation, webapp:

  * Generates **fresh EOA** `addr_f` (in-browser) and **broadcasts**:

    * `from = addr_d` (derived),
    * `to = addr_f`,
    * `value = balance(addr_d) - gas`.
  * Gas comes from the received ETH itself.
  * Block export of `privkey_d` by default; allow export only behind **WebAuthn** confirmation (optional).

---

## 4) Security Requirements

* **Entropy**: shares must be ≥128 bits. Block UI if shorter.
* **Memory-hard KDF**: scrypt as above (Argon2id optional later).
* **Origin binding**: claim link payload has `hmac = HMAC_SHA256(appSecret, phone_e164 || share_sms || nonce || mode)`.
  App refuses to proceed if HMAC invalid (optional if fully static; see §8 for static HMAC).
* **Short TTL**: link shows TTL count-down (e.g. 72h). UI warns after TTL; still technically works (no on-chain TTL).
* **Dual-channel**: high-value mode enforces PIN or split secret.
* **Immediate sweep**: prevent lingering funds at deterministic address.
* **No PII on-chain**: nothing is written to chain except normal txs.
* **E.164 normalization**: use libphonenumber.
* **Phishing**: clearly display your domain; add TLS + HSTS; refuse if framed (CSP `frame-ancestors 'none'`).
* **Device checks**: warn if not HTTPS, or if in-app browsers known to inject JS.

---

## 5) Architecture

**Pure static** (no backend required):

* **/sender** page: derives address & composes link with **HMAC** (pre-generated “build secret”; see §8).
* **/claim** page: verifies HMAC, re-derives key, sweeps.

**Optional thin backend** (recommended):

* `/hmacSign` to HMAC link payload (hide secret from frontend),
* `/ack/:id` for ack-then-fund handshake signal (server-sent events or polling),
* No custody, no escrow, no DB required (can be stateless).

---

## 6) Repo Structure

```
payto-phone/
  packages/
    web/
      src/
        pages/
          sender.tsx
          claim.tsx
        lib/
          derivation.ts        // all KDF/key math
          phone.ts             // E.164 utils
          crypto.ts            // HMAC, scrypt wrapper
          sweep.ts             // tx building & gas calc
        components/
          Qr.tsx
          CopyField.tsx
          BalanceWatcher.tsx
        styles/
      public/
      .env.example
      package.json
      vite.config.ts
    server/  (optional)
      src/
        index.ts (Express)
        routes/hmac.ts
        routes/ack.ts
      package.json
  README.md
```

---

## 7) Environment & Config

`packages/web/.env.example`

```
VITE_RPC_URL=<https provider for target chain>
VITE_CHAIN_ID=<e.g. 84532 for Base Sepolia>
VITE_APP_DOMAIN=https://app.example.com
# Only if static HMAC (demo): VITE_HMAC_KEY=dev-only-32-bytes-hex
```

`packages/server/.env.example`

```
PORT=8080
RPC_URL=...
CHAIN_ID=...
HMAC_KEY=<32 bytes hex>
CORS_ORIGIN=https://app.example.com
```

---

## 8) Link Format & HMAC

**Link** (SMS):
`https://app.example.com/claim?m=<base64url(message)>&mac=<base64url(hmac)>`

**message** (JSON, then base64url):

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

**HMAC**

* `mac = HMAC_SHA256(HMAC_KEY, canonical_json(message))`
* **Static build demo**: agent may place a dev HMAC key in env (only for local/test).
* **Prod**: use server `/hmacSign` endpoint to sign messages; front-end never stores HMAC key.

---

## 9) Core Libraries

* **TypeScript** + Vite + React.
* **Crypto / KDF**:

  * `scrypt-js` (scrypt),
  * `@noble/secp256k1`,
  * `@noble/hashes` (sha256, keccak),
  * `@scure/base` (base64url).
* **Web3**:

  * `ethers` v6.
* **Phone**:

  * `libphonenumber-js`.
* **UI**:

  * Tailwind (optional) for fast styling.

---

## 10) Key Modules (TypeScript)

### `lib/derivation.ts` (core — **must implement**)

```ts
import { scrypt } from "scrypt-js";
import * as secp from "@noble/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";

export function normalizeE164(raw: string): string { /* use libphonenumber-js */ }

function buildSalt(phoneE164: string, nonce: Uint8Array): Uint8Array { /* tag + phone + nonce */ }

async function scryptKdf(input: Uint8Array, salt: Uint8Array): Promise<Uint8Array> {
  const N = 1 << 15, r = 8, p = 1; const out = new Uint8Array(32);
  await scrypt(input, salt, N, r, p, out);
  return out;
}

function rejectToPriv(kdfOut: Uint8Array): Uint8Array {
  let x = kdfOut;
  while (!secp.utils.isValidPrivateKey(x)) {
    const tag = new TextEncoder().encode("payto-phone:rej");
    x = secp.utils.sha256(new Uint8Array([...tag, ...x]));
  }
  return x;
}

export async function deriveDeterministic(
  phoneRaw: string,
  mode: "pin"|"split",
  shareSms: Uint8Array,
  secondFactor: Uint8Array, // SHA256(pin) OR share_alt
  nonce: Uint8Array
) {
  const phone = normalizeE164(phoneRaw);
  if (shareSms.length < 16 || secondFactor.length < 16) throw new Error("weak factors");
  let input: Uint8Array;
  if (mode === "pin") {
    input = new Uint8Array(shareSms.length + secondFactor.length);
    input.set(shareSms,0); input.set(secondFactor,shareSms.length);
  } else {
    const concat = new Uint8Array(shareSms.length + secondFactor.length);
    concat.set(shareSms,0); concat.set(secondFactor,shareSms.length);
    input = new Uint8Array(await crypto.subtle.digest("SHA-256", concat));
  }
  const salt = buildSalt(phone, nonce);
  const kdfOut = await scryptKdf(input, salt);
  const priv = rejectToPriv(kdfOut);
  const pub = secp.getPublicKey(priv, false);
  const addr = "0x" + Buffer.from(keccak_256(pub.slice(1)).slice(-20)).toString("hex");
  return { priv, address: addr };
}
```

### `lib/sweep.ts` (auto-sweep)

```ts
import { ethers } from "ethers";
export async function autoSweep(
  rpcUrl: string,
  privKeyHex: string,
  destAddress: string
) {
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privKeyHex, provider);
  const bal = await provider.getBalance(wallet.address);
  if (bal === 0n) throw new Error("no funds");
  // estimate gas for simple transfer
  const gasPrice = await provider.getGasPrice();
  const gasLimit = 21000n;
  const fee = gasPrice * gasLimit;
  if (bal <= fee) throw new Error("insufficient for gas");
  const value = bal - fee;
  const tx = await wallet.sendTransaction({ to: destAddress, value, gasLimit: 21000 });
  return await tx.wait();
}
```

### `lib/crypto.ts` (HMAC + utils)

```ts
import { createHmac } from "crypto"; // Node polyfill or WebCrypto subtle with importKey
export function hmacSign(keyHex: string, payload: string): string {
  return createHmac("sha256", Buffer.from(keyHex.replace(/^0x/,""),"hex"))
    .update(payload).digest("base64url");
}
```

---

## 11) Pages (high level)

### `/sender`

* Fields: Phone (E.164), Mode (PIN / Split), PIN (if PIN mode), Chain (select), Amount helper (no on-chain send; just compute address).
* Actions:

  * **Generate** → produce `nonce`, `share_sms`, (and `share_alt`).
  * Show: destination **Address QR**, **claim link** (with HMAC), and **second factor** instructions (PIN text or copyable `share_alt`).
  * Optional **Ack** panel (poll `/ack/:id` if server exists).
  * **Fund** helper (copy address, open wallet deeplink).
  * **Watch**: show balance & sweep/claim status (via polling provider).

### `/claim`

* Parse `m` and `mac`, verify HMAC, check TTL.
* Ask user to:

  * Confirm phone (E.164),
  * Enter PIN **or** paste alt share.
* Derive deterministic wallet; show derived address & balance.
* Generate **fresh wallet** in-browser; **auto-sweep** (show progress, then tx hash).
* Present backup/export: show mnemonic or private key for fresh wallet (optional **WebAuthn gate**).

---

## 12) Acceptance Criteria

* **Determinism**: Same inputs produce the same address on sender & receiver.
* **Security gates**:

  * Reject weak shares (<128-bit).
  * HMAC check fails → claim flow blocked.
  * Only supports HTTPS origin set in `VITE_APP_DOMAIN`.
* **Auto-sweep** succeeds on testnet with funded deterministic address.
* **No private key in SMS** or link parameters besides `share_sms + nonce`.
* **PIN mode** & **Split mode** both functional.
* **Ack-then-fund** (if backend present) toggles funding availability post-ack.

---

## 13) Testing

* **Unit** (derivation):

  * Phone normalization (various formats → same E.164).
  * Determinism (vector tests).
  * Rejection sampling never outputs 0 or ≥ n.
  * Different PIN ⇒ different address.
  * Different nonce ⇒ different address.
* **Integration**:

  * Sender → claim link → Receiver → auto-sweep on Base Sepolia.
  * Invalid HMAC blocked.
  * Weak share blocked.
* **Security checks**:

  * CSP headers present, HSTS, frame busting.
  * Link tamper changes `mac` → blocked.

---

## 14) Deployment

* **Frontend**: Vercel/Netlify/GitHub Pages (static). Set env vars.
* **Optional server**: Fly.io/Render/Heroku (only for HMAC & ack).
* **RPC**: Infura/Alchemy (free tier for testnets).
* **Chains**: Default **Base Sepolia**; allow switching to **Arbitrum Sepolia**.

---

## 15) Roadmap (after MVP)

* WebAuthn passkeys to gate export & enable true wallet-less persistent accounts.
* Switch scrypt → **Argon2id** (WASM) for stronger memory hardness.
* Optional **refund** path: migrate to escrow contract (Option 2) with same UX.
* Add **two-channel wizard** for high-value sends (QR + SMS).
* AA smart wallet auto-deployment (ERC-4337) for gasless claims on L2.

---

## 16) Optional Solidity (future upgrade: one-way escrow)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract OneWayEscrow {
    bytes32 public immutable secretHash;
    bool public claimed;
    constructor(bytes32 _secretHash) payable {
        require(msg.value > 0, "no funds");
        secretHash = _secretHash;
    }
    function claim(bytes calldata preimage, address payable to) external {
        require(!claimed, "claimed");
        require(keccak256(preimage) == secretHash, "bad preimage");
        claimed = true;
        (bool ok,) = to.call{value: address(this).balance}("");
        require(ok, "xfer fail");
    }
}
```

---

## 17) Dev Notes for Agent

* Use **libphonenumber-js** for normalization (`parsePhoneNumberFromString`).
* Prefer **ethers v6**. Keep transactions simple (21000 gas transfers).
* Build KDF & derivation in a **single, audited file**. No surprises.
* Keep shares in **memory only**, never store in localStorage; offer a “copy” only for second factor if needed.
* Add a **“tiny test send first”** banner in UI.

---

This spec gives your agent everything to build the MVP quickly, safely, and with room to grow. If you want me to generate the initial repo (TS scaffolding + the derivation module + both pages wired to Base Sepolia), say the word and I’ll drop it in.

