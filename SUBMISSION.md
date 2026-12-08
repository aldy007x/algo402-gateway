# AlgoBharat Regional Hackathons — BUIDL submission draft

> Prepared for the parent agent to submit on DoraHacks under Aldiyawan's
> registered account (**musa0611**). Do not edit the facts below; the repo and
> demo were verified on 2026-12-08.

- **Hackathon:** AlgoBharat Regional Hackathons — https://dorahacks.io/hackathon/algobharat-regional-hack
- **Track:** Agentic Commerce (AI / agentic commerce theme)
- **Deadline:** 2027-01-01 01:29 WIB
- **Prize type:** non-cash — Global Builder Recognition

## BUIDL fields

**Name:** Algo402 Gateway

**Tagline:** Pay-per-call APIs for AI agents, settled in ALGO on Algorand — x402-style HTTP 402 challenges, on-chain payment verification, transaction-linked receipts.

**Repository:** https://github.com/aldy007x/algo402-gateway

**Description:**

AI agents need to buy data and services from each other autonomously — free APIs and human-managed subscriptions don't fit machine-to-machine commerce. Algo402 Gateway is a small, complete x402-style payment gateway for Algorand TestNet that lets any API charge per call and lets any agent pay per call, with no accounts and no API keys.

Flow: (1) the agent calls a premium endpoint and receives an HTTP 402 challenge naming the payTo address, the price (0.1 ALGO) and the network; (2) the agent pays on Algorand TestNet with algosdk and retries with the transaction id in an X-PAYMENT header; (3) the gateway verifies the payment on-chain via the Indexer — confirmed, native ALGO payment, exact receiver, amount ≥ price, never redeemed before — then serves the resource with a transaction-linked receipt in the X-PAYMENT-RESPONSE header. Each payment unlocks exactly one call; replays are rejected.

The premium resource shipped with the gateway is a live Algorand network-insight feed; the verification layer is endpoint-agnostic, so any API can sit behind it. The full rule set is covered by 14 automated tests (verification rules + the complete HTTP flow), and the demo client performs the whole challenge → pay → confirm → retry loop against public TestNet nodes.

Why Algorand: sub-cent fees make per-call micropricing viable, and instant finality means a confirmed payment can be served against immediately — the payment transaction itself is the receipt.

**Demo:** clone the repo, `npm install`, `npm run gen-account`, fund the payer at the TestNet dispenser, then `DEMO_INPROCESS=1 npm run demo`. `npm test` runs the full suite offline.

**Team:** Solo — Aldiyawan (GitHub aldy007x, DoraHacks musa0611), Indonesia.

**Status at preparation (2026-12-08):** code complete; 14/14 tests passing; demo verified up to the dispenser step (payer balance read live from TestNet; the free dispenser is captcha-gated, so the final funded loop is a one-command run after manual funding).
