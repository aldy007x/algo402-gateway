// Algo402 Gateway — a pay-per-call API for AI agents on Algorand TestNet.
//
// Flow (x402-style):
//   1. Client calls a premium endpoint without payment
//        -> HTTP 402 + a payment challenge (payTo, amount, network, asset).
//   2. Client pays on Algorand TestNet and retries with header
//        X-PAYMENT: <transaction id>
//   3. Gateway verifies the payment on-chain (see verify.js). On success it
//      serves the resource and returns a transaction-linked receipt in the
//      X-PAYMENT-RESPONSE header. Each txid can be redeemed exactly once.

import { createServer } from 'node:http';
import { config as defaultConfig } from './config.js';
import { verifyPayment, lookupTxViaIndexer } from './verify.js';

function paymentChallenge(cfg, resource) {
  return {
    x402Version: 1,
    error: 'payment_required',
    accepts: [
      {
        scheme: 'exact',
        network: cfg.network,
        asset: 'ALGO',
        maxAmountRequired: String(cfg.priceMicroAlgo),
        unit: 'microALGO',
        payTo: cfg.payTo,
        resource,
        mimeType: 'application/json',
        description:
          'Pay the exact ALGO amount to payTo on Algorand TestNet, then retry with header "X-PAYMENT: <txId>".',
      },
    ],
  };
}

function extractTxId(headerValue) {
  if (!headerValue) return null;
  const raw = String(headerValue).trim();
  // Plain txid form.
  if (/^[A-Z2-7]{52}$/.test(raw)) return raw;
  // Base64 JSON form: {"txId": "..."} (x402-style payloads).
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    if (parsed && typeof parsed.txId === 'string') return parsed.txId;
  } catch {
    /* not base64 JSON */
  }
  return raw; // let the verifier reject malformed values
}

async function buildInsight(cfg) {
  // The premium resource: a live Algorand TestNet snapshot an agent can act
  // on (chain liveness + timing), fetched fresh from a public algod node.
  try {
    const res = await fetch(`${cfg.algodUrl}/v2/status`);
    if (!res.ok) throw new Error(`algod HTTP ${res.status}`);
    const status = await res.json();
    const lastRound = status['last-round'];
    return {
      resource: 'network-insight',
      network: cfg.network,
      lastRound,
      catchupTimeMs: status['catchup-time'],
      timeSinceLastRoundMs: status['time-since-last-round'],
      insight:
        status['catchup-time'] === 0
          ? 'Node is fully synced; finality on Algorand is instant, so the payment you just made is already irreversible.'
          : 'Node is still catching up; treat very recent payments with care.',
      servedAt: new Date().toISOString(),
    };
  } catch {
    return {
      resource: 'network-insight',
      network: cfg.network,
      insight: 'Live node unreachable from the gateway; payment was still verified on-chain via the Indexer.',
      servedAt: new Date().toISOString(),
    };
  }
}

export function createGateway(overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  if (!cfg.payTo) {
    throw new Error('payTo is not configured: set PAY_TO or run `npm run gen-account` first.');
  }
  const usedTxIds = new Set();
  const lookupTx = overrides.lookupTx ?? ((txId) => lookupTxViaIndexer(cfg.indexerUrl, txId));

  const server = createServer(async (req, res) => {
    const send = (status, body, extraHeaders = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...extraHeaders });
      res.end(JSON.stringify(body, null, 2));
    };

    if (req.method === 'GET' && req.url === '/') {
      return send(200, {
        service: 'algo402-gateway',
        description: 'Pay-per-call API for AI agents, settled in ALGO on Algorand TestNet (x402-style).',
        premiumEndpoints: ['/api/network-insight'],
        priceMicroAlgo: cfg.priceMicroAlgo,
        payTo: cfg.payTo,
        network: cfg.network,
      });
    }

    if (req.method === 'GET' && req.url === '/api/network-insight') {
      const txId = extractTxId(req.headers['x-payment']);
      if (!txId) {
        return send(402, paymentChallenge(cfg, '/api/network-insight'));
      }
      const result = await verifyPayment({
        txId,
        lookupTx,
        payTo: cfg.payTo,
        minAmount: cfg.priceMicroAlgo,
        usedTxIds,
      });
      if (!result.ok) {
        return send(402, { ...paymentChallenge(cfg, '/api/network-insight'), paymentError: result.reason });
      }
      const insight = await buildInsight(cfg);
      const receiptHeader = Buffer.from(JSON.stringify(result.receipt)).toString('base64');
      return send(200, { ...insight, receipt: result.receipt }, { 'x-payment-response': receiptHeader });
    }

    return send(404, { error: 'not_found' });
  });

  return { server, config: cfg };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { server, config: cfg } = createGateway();
  server.listen(cfg.port, () => {
    console.log(`algo402-gateway listening on http://localhost:${cfg.port}`);
    console.log(`premium endpoint: GET /api/network-insight — ${cfg.priceMicroAlgo} microALGO to ${cfg.payTo}`);
  });
}
