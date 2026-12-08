// On-chain payment verification for the Algo402 Gateway.
//
// A payment is accepted only when ALL of the following hold:
//   1. the transaction exists on Algorand TestNet and is confirmed;
//   2. it is a plain payment (type "pay") of the native ALGO asset;
//   3. the receiver is exactly the gateway's payTo address;
//   4. the amount is at least the configured price;
//   5. the same txid has not already been redeemed (replay protection).
//
// The transaction lookup is injectable so the whole rule set can be unit
// tested without network access; production uses the public Indexer.

export async function lookupTxViaIndexer(indexerUrl, txId) {
  const res = await fetch(`${indexerUrl}/v2/transactions/${encodeURIComponent(txId)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`indexer lookup failed: HTTP ${res.status}`);
  const body = await res.json();
  return body.transaction ?? null;
}

export async function verifyPayment({ txId, lookupTx, payTo, minAmount, usedTxIds }) {
  if (!txId || typeof txId !== 'string' || txId.length < 32) {
    return { ok: false, reason: 'missing_or_malformed_txid' };
  }
  if (usedTxIds.has(txId)) {
    return { ok: false, reason: 'payment_already_redeemed' };
  }

  let tx;
  try {
    tx = await lookupTx(txId);
  } catch (err) {
    return { ok: false, reason: `lookup_failed: ${err.message}` };
  }
  if (!tx) return { ok: false, reason: 'transaction_not_found' };

  if (!tx['confirmed-round']) return { ok: false, reason: 'transaction_not_confirmed' };
  if (tx['tx-type'] !== 'pay') return { ok: false, reason: 'not_a_payment_transaction' };

  const payment = tx['payment-transaction'] ?? {};
  if (payment.receiver !== payTo) return { ok: false, reason: 'wrong_receiver' };
  if (typeof payment.amount !== 'number' || payment.amount < minAmount) {
    return { ok: false, reason: 'amount_below_price' };
  }

  usedTxIds.add(txId);
  return {
    ok: true,
    receipt: {
      txId,
      payer: tx.sender,
      payTo: payment.receiver,
      amountMicroAlgo: payment.amount,
      confirmedRound: tx['confirmed-round'],
      network: 'algorand-testnet',
    },
  };
}
