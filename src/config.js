// Central configuration for the Algo402 Gateway.
// Everything is overridable by environment variables; secrets are never read
// from here — account mnemonics live only in .keys/ (gitignored, mode 600).

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function payToFromKeys() {
  const p = join(root, '.keys', 'payto.json');
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8')).address ?? null;
  } catch {
    return null;
  }
}

export const config = {
  port: Number(process.env.PORT ?? 8402),
  // Price of one premium API call, in microALGO (default 0.1 ALGO).
  priceMicroAlgo: Number(process.env.PRICE_MICROALGO ?? 100_000),
  // Address that receives payments. PAY_TO env wins; otherwise the generated
  // merchant account in .keys/payto.json is used.
  payTo: process.env.PAY_TO ?? payToFromKeys(),
  network: process.env.ALGO_NETWORK ?? 'algorand-testnet',
  algodUrl: process.env.ALGOD_URL ?? 'https://testnet-api.algonode.cloud',
  indexerUrl: process.env.INDEXER_URL ?? 'https://testnet-idx.algonode.cloud',
};
