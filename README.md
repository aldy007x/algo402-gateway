# Algo402 Gateway

**Pay-per-call APIs for AI agents, settled in ALGO on Algorand — an x402-style gateway with on-chain payment verification and transaction-linked receipts.**

Built for the **AlgoBharat Regional Hackathons** (DoraHacks) — Agentic Commerce track.

AI agents increasingly need to *buy* data and services from each other, not just call free APIs. Algo402 Gateway lets any API provider charge per call and lets any agent pay autonomously: no accounts, no API keys, no subscriptions — the HTTP request itself carries the payment proof, and Algorand's instant finality makes the payment irreversible the moment it confirms (~3 seconds).

## How it works

```
Agent (client)                     Algo402 Gateway                 Algorand TestNet
     |                                    |                                |
     |  GET /api/network-insight          |                                |
     | ---------------------------------> |                                |
     |  402 Payment Required              |                                |
     |  { payTo, 100000 microALGO,        |                                |
     |    network: algorand-testnet }     |                                |
     | <--------------------------------- |                                |
     |  payment transaction (algosdk)     |                                |
     | -------------------------------------------------------------->  |
     |  GET + header  X-PAYMENT: <txId>   |                                |
     | ---------------------------------> |  verify tx via Indexer         |
     |                                    | ---------------------------->  |
     |  200 OK + content + receipt        |  confirmed, right receiver,    |
     |  X-PAYMENT-RESPONSE: <receipt>     |  amount >= price, not replayed |
     | <--------------------------------- |                                |
```

A payment is redeemed **exactly once**: the gateway checks, on-chain, that the
transaction is confirmed, is a native ALGO payment, pays the exact `payTo`
address, meets the price, and has never been redeemed before
(see [`src/verify.js`](src/verify.js)).

## Quickstart

```bash
npm install

# 1. Create the throwaway TestNet accounts (merchant + agent payer).
#    Keys land in .keys/ with mode 600 and are never committed.
npm run gen-account

# 2. Fund the PAYER address (printed above) with free TestNet ALGO:
#    https://bank.testnet.algorand.network/

# 3. Run the full loop in one command (gateway boots in-process):
DEMO_INPROCESS=1 npm run demo

# …or run the gateway as a standalone server and call it from anywhere:
npm start          # http://localhost:8402
npm run demo       # in a second terminal
```

## API

### `GET /`
Public service index: price, `payTo`, network, premium endpoints.

### `GET /api/network-insight` (premium)
The paid resource — a live Algorand TestNet snapshot (last round, sync state,
finality note) fetched fresh from a public algod node.

**Unpaid response — `402`:**
```json
{
  "x402Version": 1,
  "error": "payment_required",
  "accepts": [{
    "scheme": "exact",
    "network": "algorand-testnet",
    "asset": "ALGO",
    "maxAmountRequired": "100000",
    "unit": "microALGO",
    "payTo": "32EGCJPNOJG26RRSD2F3FDJY22AQPA7PWGURRTZA5GUFQIQ6FRSRZ3QOFM",
    "resource": "/api/network-insight",
    "mimeType": "application/json"
  }]
}
```

**Paid request:** retry with header `X-PAYMENT: <txId>` (a base64 JSON
`{"txId": "…"}` payload is also accepted).

**Paid response — `200`:** the resource plus a `receipt`
(`txId`, `payer`, `payTo`, `amountMicroAlgo`, `confirmedRound`, `network`),
mirrored base64-encoded in the `X-PAYMENT-RESPONSE` header. Every successful
response is therefore provably linked to its settlement transaction.

Rejected payments return `402` with a machine-readable `paymentError`
(`transaction_not_found`, `transaction_not_confirmed`,
`not_a_payment_transaction`, `wrong_receiver`, `amount_below_price`,
`payment_already_redeemed`, …).

## Tests

```bash
npm test   # 14 tests, node:test — no network needed
```

- `test/verify.test.js` — every acceptance/rejection rule of the verifier.
- `test/server.test.js` — the full HTTP flow against the real server with an
  injected Indexer stub: challenge shape, unknown/under-priced payments,
  successful unlock with receipt header, and replay rejection.

Live wiring is also proven: the demo reads the payer's real TestNet balance
via algod and the gateway serves real TestNet status in the paid resource;
only the free dispenser step (captcha-gated) is manual.

## Reference TestNet accounts

| Role    | Address |
| ------- | ------- |
| payTo (merchant) | `32EGCJPNOJG26RRSD2F3FDJY22AQPA7PWGURRTZA5GUFQIQ6FRSRZ3QOFM` |
| payer (agent)    | `RAUJYYN7XU5YTUHUZF5QCJJ42UM73Q2AYEESVZB6OAIY3ONDTXYVUGUFXE` |

Throwaway accounts generated for this demo — TestNet only, keys never leave
`.keys/` (gitignored, mode 600).

## Project structure

```
src/config.js    env-driven config (price, payTo, nodes, port)
src/verify.js    on-chain payment verification rules (Indexer-backed)
src/server.js    the gateway: 402 challenges, paid resource, receipts
scripts/demo.mjs        end-to-end agent client (algosdk pay + retry)
scripts/gen-account.mjs throwaway TestNet account generator
test/                   verification rules + full HTTP flow tests
```

## Why Algorand for agentic payments

- **Fees of a fraction of a cent** make 0.1-ALGO-per-call pricing viable.
- **Instant finality** — a confirmed payment can never be reorganised away,
  so the gateway can serve content immediately after confirmation.
- **Atomic, account-model simplicity** — a plain payment transaction *is* the
  receipt; no contract deployment is needed to start charging.

## Roadmap

- ASA (e.g. USDC) pricing alongside native ALGO
- Facilitator mode: a hosted verifier other APIs can delegate to
- Per-endpoint price catalogue and agent budget caps ("leashes") per payer
- MainNet deployment once TestNet validation completes

## License

MIT
