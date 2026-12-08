// Generates the two throwaway TestNet accounts the demo needs:
//   .keys/payto.json  — the gateway merchant (receives payments)
//   .keys/payer.json  — the demo client (an "AI agent" wallet that pays)
// Files are written with mode 600 inside .keys/ (gitignored). These are
// testnet-only throwaway keys; never use them on MainNet.

import algosdk from 'algosdk';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const keysDir = join(dirname(fileURLToPath(import.meta.url)), '..', '.keys');

function gen(name) {
  const path = join(keysDir, `${name}.json`);
  if (existsSync(path)) {
    const existing = JSON.parse(readFileSync(path, 'utf8'));
    console.log(`${name}: already exists (${existing.address}), keeping it`);
    return existing;
  }
  const acct = algosdk.generateAccount();
  const record = { address: acct.addr.toString(), mnemonic: algosdk.secretKeyToMnemonic(acct.sk) };
  writeFileSync(path, JSON.stringify(record, null, 2), { mode: 0o600 });
  console.log(`${name}: ${record.address}  ->  ${path} (mode 600)`);
  return record;
}

const payto = gen('payto');
const payer = gen('payer');

console.log('\nNext step — fund the PAYER account with TestNet ALGO (free):');
console.log('  Dispenser: https://bank.testnet.algorand.network/');
console.log(`  Payer address: ${payer.address}`);
console.log('  (The payTo/merchant account does not need funding.)');
console.log(`\nGateway payTo is auto-read from .keys/payto.json: ${payto.address}`);
