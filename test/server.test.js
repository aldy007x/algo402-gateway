import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createGateway } from '../src/server.js';

const PAY_TO = 'MERCHANT7AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const TX_GOOD = 'A'.repeat(52);
const TX_CHEAP = 'B'.repeat(52);
const TX_UNKNOWN = 'C'.repeat(52);

const txs = {
  [TX_GOOD]: {
    id: TX_GOOD,
    'tx-type': 'pay',
    sender: 'PAYERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    'confirmed-round': 41_234_567,
    'payment-transaction': { amount: 100_000, receiver: PAY_TO },
  },
  [TX_CHEAP]: {
    id: TX_CHEAP,
    'tx-type': 'pay',
    sender: 'PAYERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    'confirmed-round': 41_234_568,
    'payment-transaction': { amount: 10, receiver: PAY_TO },
  },
};

let server;
let baseUrl;

before(async () => {
  ({ server } = createGateway({
    payTo: PAY_TO,
    priceMicroAlgo: 100_000,
    lookupTx: async (txId) => txs[txId] ?? null,
  }));
  await new Promise((r) => server.listen(0, r));
  baseUrl = `http://localhost:${server.address().port}`;
});

after(() => server.close());

test('service index is public and describes the offer', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.payTo, PAY_TO);
  assert.equal(body.priceMicroAlgo, 100_000);
});

test('unpaid premium call returns a well-formed 402 challenge', async () => {
  const res = await fetch(`${baseUrl}/api/network-insight`);
  assert.equal(res.status, 402);
  const body = await res.json();
  assert.equal(body.x402Version, 1);
  const accept = body.accepts[0];
  assert.equal(accept.scheme, 'exact');
  assert.equal(accept.network, 'algorand-testnet');
  assert.equal(accept.asset, 'ALGO');
  assert.equal(accept.maxAmountRequired, '100000');
  assert.equal(accept.payTo, PAY_TO);
});

test('unknown txid is rejected with 402', async () => {
  const res = await fetch(`${baseUrl}/api/network-insight`, { headers: { 'x-payment': TX_UNKNOWN } });
  assert.equal(res.status, 402);
  const body = await res.json();
  assert.equal(body.paymentError, 'transaction_not_found');
});

test('under-priced payment is rejected with 402', async () => {
  const res = await fetch(`${baseUrl}/api/network-insight`, { headers: { 'x-payment': TX_CHEAP } });
  assert.equal(res.status, 402);
  const body = await res.json();
  assert.equal(body.paymentError, 'amount_below_price');
});

test('a valid payment unlocks the resource with a tx-linked receipt', async () => {
  const res = await fetch(`${baseUrl}/api/network-insight`, { headers: { 'x-payment': TX_GOOD } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.resource, 'network-insight');
  assert.equal(body.receipt.txId, TX_GOOD);
  assert.equal(body.receipt.amountMicroAlgo, 100_000);
  const headerReceipt = JSON.parse(Buffer.from(res.headers.get('x-payment-response'), 'base64').toString('utf8'));
  assert.equal(headerReceipt.txId, TX_GOOD);
});

test('the same payment cannot be redeemed twice', async () => {
  const res = await fetch(`${baseUrl}/api/network-insight`, { headers: { 'x-payment': TX_GOOD } });
  assert.equal(res.status, 402);
  const body = await res.json();
  assert.equal(body.paymentError, 'payment_already_redeemed');
});
