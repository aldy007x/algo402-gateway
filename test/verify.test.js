import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyPayment } from '../src/verify.js';

const PAY_TO = 'MERCHANT7AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const TXID = 'TXIDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const goodTx = {
  id: TXID,
  'tx-type': 'pay',
  sender: 'PAYERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'confirmed-round': 41_234_567,
  'payment-transaction': { amount: 100_000, receiver: PAY_TO },
};

const lookup = (tx) => async () => tx;
const base = { payTo: PAY_TO, minAmount: 100_000 };

test('accepts a confirmed, correctly-addressed, full-price payment', async () => {
  const used = new Set();
  const r = await verifyPayment({ txId: TXID, lookupTx: lookup(goodTx), usedTxIds: used, ...base });
  assert.equal(r.ok, true);
  assert.equal(r.receipt.txId, TXID);
  assert.equal(r.receipt.amountMicroAlgo, 100_000);
  assert.equal(r.receipt.confirmedRound, 41_234_567);
  assert.ok(used.has(TXID));
});

test('rejects a replayed txid', async () => {
  const used = new Set([TXID]);
  const r = await verifyPayment({ txId: TXID, lookupTx: lookup(goodTx), usedTxIds: used, ...base });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'payment_already_redeemed');
});

test('rejects an unknown transaction', async () => {
  const r = await verifyPayment({ txId: TXID, lookupTx: lookup(null), usedTxIds: new Set(), ...base });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'transaction_not_found');
});

test('rejects an unconfirmed transaction', async () => {
  const tx = { ...goodTx, 'confirmed-round': 0 };
  const r = await verifyPayment({ txId: TXID, lookupTx: lookup(tx), usedTxIds: new Set(), ...base });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'transaction_not_confirmed');
});

test('rejects a non-payment transaction (asset transfer)', async () => {
  const tx = { ...goodTx, 'tx-type': 'axfer' };
  const r = await verifyPayment({ txId: TXID, lookupTx: lookup(tx), usedTxIds: new Set(), ...base });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'not_a_payment_transaction');
});

test('rejects a payment to the wrong receiver', async () => {
  const tx = { ...goodTx, 'payment-transaction': { amount: 100_000, receiver: 'SOMEONEELSEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' } };
  const r = await verifyPayment({ txId: TXID, lookupTx: lookup(tx), usedTxIds: new Set(), ...base });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'wrong_receiver');
});

test('rejects an under-priced payment', async () => {
  const tx = { ...goodTx, 'payment-transaction': { amount: 99_999, receiver: PAY_TO } };
  const r = await verifyPayment({ txId: TXID, lookupTx: lookup(tx), usedTxIds: new Set(), ...base });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'amount_below_price');
});

test('rejects a malformed txid without touching the network', async () => {
  let called = false;
  const r = await verifyPayment({
    txId: 'short',
    lookupTx: async () => { called = true; return goodTx; },
    usedTxIds: new Set(),
    ...base,
  });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'missing_or_malformed_txid');
  assert.equal(called, false);
});
