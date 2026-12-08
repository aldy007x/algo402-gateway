// End-to-end demo client: an "AI agent" that buys one API call.
//
//   1. GET the premium endpoint           -> receives HTTP 402 challenge
//   2. Build + sign + submit an ALGO payment on Algorand TestNet (algosdk)
//   3. Wait for confirmation, then retry with header  X-PAYMENT: <txId>
//   4. Print the served content and the transaction-linked receipt
//
// Run the gateway first (`npm start`) or let this script boot one in-process
// with DEMO_INPROCESS=1. Fund the payer first: `npm run gen-account` prints
// the dispenser link. If the payer is unfunded the script still demonstrates
// step 1 and reports exactly what is missing.

import algosdk from 'algosdk';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keysDir = join(root, '.keys');
const ALGOD = process.env.ALGOD_URL ?? 'https://testnet-api.algonode.cloud';
const BASE = process.env.GATEWAY_URL ?? 'http://localhost:8402';

function loadAccount(name) {
  const p = join(keysDir, `${name}.json`);
  if (!existsSync(p)) return null;
  const { mnemonic } = JSON.parse(readFileSync(p, 'utf8'));
  return algosdk.mnemonicToSecretKey(mnemonic);
}

async function main() {
  let inprocess = null;
  if (process.env.DEMO_INPROCESS === '1') {
    const { createGateway } = await import('../src/server.js');
    inprocess = createGateway();
    await new Promise((r) => inprocess.server.listen(0, r));
    inprocess.url = `http://localhost:${inprocess.server.address().port}`;
    console.log(`[demo] in-process gateway on ${inprocess.url}`);
  }
  const base = inprocess?.url ?? BASE;

  // --- Step 1: unpaid call -> 402 challenge -------------------------------
  const first = await fetch(`${base}/api/network-insight`);
  const challenge = await first.json();
  console.log(`[1] GET /api/network-insight -> HTTP ${first.status}`);
  if (first.status !== 402) throw new Error('expected a 402 challenge');
  const accept = challenge.accepts[0];
  console.log(`    challenge: pay ${accept.maxAmountRequired} ${accept.unit} to ${accept.payTo} on ${accept.network}`);

  // --- Step 2: pay on Algorand TestNet ------------------------------------
  const payer = loadAccount('payer');
  if (!payer) {
    console.log('[2] No payer account yet — run `npm run gen-account`, fund it, and re-run the demo.');
    inprocess?.server.close();
    return;
  }
  const algod = new algosdk.Algodv2('', ALGOD, '');
  const info = await algod.accountInformation(payer.addr).do();
  const balance = Number(info.amount);
  const price = Number(accept.maxAmountRequired);
  console.log(`[2] payer ${payer.addr} balance: ${balance} microALGO`);
  if (balance < price + 1000) {
    console.log(`    Insufficient TestNet funds (need at least ${price + 1000} microALGO incl. fee).`);
    console.log('    Fund the payer free at https://bank.testnet.algorand.network/ and re-run.');
    inprocess?.server.close();
    return;
  }

  const params = await algod.getTransactionParams().do();
  const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: payer.addr,
    receiver: accept.payTo,
    amount: price,
    suggestedParams: params,
    note: new TextEncoder().encode('algo402-gateway: network-insight x1'),
  });
  const signed = txn.signTxn(payer.sk);
  const { txid } = await algod.sendRawTransaction(signed).do();
  console.log(`    payment submitted: ${txid}`);
  await algosdk.waitForConfirmation(algod, txid, 4);
  console.log('    payment confirmed on Algorand TestNet');

  // --- Step 3: retry with proof of payment --------------------------------
  const second = await fetch(`${base}/api/network-insight`, { headers: { 'X-PAYMENT': txid } });
  const body = await second.json();
  console.log(`[3] GET with X-PAYMENT -> HTTP ${second.status}`);
  console.log(JSON.stringify(body, null, 2));
  if (second.status !== 200) throw new Error(`expected 200 after payment, got ${second.status}`);
  console.log('[demo] SUCCESS — paid API call served with a transaction-linked receipt.');
  inprocess?.server.close();
}

main().catch((err) => {
  console.error('[demo] failed:', err.message);
  process.exit(1);
});
