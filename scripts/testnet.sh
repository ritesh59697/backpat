#!/usr/bin/env bash
# BSC testnet, one step at a time. Settings come from .env.testnet (git ignored).
#   scripts/testnet.sh wallet   make the test wallet and print its address
#   scripts/testnet.sh budget   its balance and the test BNB needed at the live gas price
#   scripts/testnet.sh deploy   deploy Backpat (asks you to type yes)
#   scripts/testnet.sh seed     open demo tables (asks you to type yes). SEED_TABLES=2 opens two.
#   scripts/testnet.sh gas-wallet   make and fund the wallet that pays visitors on the hosted site (asks twice)
#   scripts/testnet.sh gas-key      copy its key to the clipboard for the host. Never shows it.
#   scripts/testnet.sh app      run the app on this computer against testnet
#   scripts/testnet.sh hosted   build the site as the host will, after seeding. Sends nothing.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE="${ENV_FILE:-.env.testnet}"
if [ ! -f "$ENV_FILE" ]; then
  cp testnet.env.example "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi
set -a
# The defaults first, so a file made before a new setting still works.
. ./testnet.env.example
. "./$ENV_FILE"
set +a
: "${BSC_TESTNET_RPC_URL:?set it in $ENV_FILE}" "${VITE_CHAIN_ID:?set it in $ENV_FILE}"
export VITE_RPC_URL="$BSC_TESTNET_RPC_URL"

need_chain() {
  [ "$(cast chain-id --rpc-url "$BSC_TESTNET_RPC_URL")" = "$VITE_CHAIN_ID" ] || { echo "The RPC is not chain $VITE_CHAIN_ID." >&2; exit 1; }
}
need_wallet() {
  [ -n "${SEED_MNEMONIC:-}" ] || { echo "No test wallet yet: scripts/testnet.sh wallet" >&2; exit 1; }
}
# Every step that spends from the test wallet waits for a typed yes.
confirm() {
  read -r -p "Type yes to $1 on chain $VITE_CHAIN_ID: " answer
  [ "$answer" = "yes" ] || { echo "Nothing was sent."; exit 1; }
}

case "${1:-}" in
  wallet)
    node web/scripts/new-wallet.mjs "$ENV_FILE"
    ;;
  budget)
    need_chain
    (cd web && node scripts/testnet-budget.mjs)
    ;;
  deploy)
    need_chain
    need_wallet
    confirm "deploy Backpat"
    (cd contracts && forge script script/Deploy.s.sol --rpc-url "$BSC_TESTNET_RPC_URL" --broadcast --slow --legacy)
    (cd web && node scripts/sync.mjs)
    ;;
  seed)
    need_chain
    need_wallet
    confirm "open ${SEED_TABLES:-the usual number of} demo tables from the test wallet"
    (cd web && node scripts/seed.mjs)
    ;;
  gas-wallet)
    need_chain
    need_wallet
    if [ ! -f "$GAS_ENV_FILE" ]; then
      confirm "make a new gas wallet and save its key in $GAS_ENV_FILE on this computer"
      env -u SEED_MNEMONIC node web/scripts/gas-wallet.mjs make "$GAS_ENV_FILE"
    fi
    node web/scripts/gas-wallet.mjs show "$GAS_ENV_FILE" "$GAS_WALLET_AMOUNT"
    confirm "send this one transfer"
    node web/scripts/gas-wallet.mjs send "$GAS_ENV_FILE" "$GAS_WALLET_AMOUNT"
    ;;
  gas-key)
    grep -q '^DRIP_KEY=0x' "$GAS_ENV_FILE" 2>/dev/null || { echo "No gas wallet yet: scripts/testnet.sh gas-wallet" >&2; exit 1; }
    sed -n 's/^DRIP_KEY=//p' "$GAS_ENV_FILE" | tr -d '\n' | pbcopy
    echo "The gas wallet key is on the clipboard. Paste it into DRIP_KEY, then clear the clipboard: pbcopy < /dev/null"
    ;;
  app)
    need_chain
    need_wallet
    confirm "run a gas drip that pays visitors from the test wallet"
    node web/scripts/drip-local.mjs &
    trap 'kill $! 2>/dev/null || true' EXIT
    # The dev server has no use for the wallet phrase.
    env -u SEED_MNEMONIC VITE_DRIP_URL="http://127.0.0.1:$DRIP_PORT" npm --prefix web run dev -- --port "$APP_PORT" --strictPort
    ;;
  hosted)
    need_chain
    # The site ships only this chain's addresses and tables, not the ones from a local chain.
    node -e '
      const fs = require("fs"), id = process.env.VITE_CHAIN_ID;
      const load = (f) => JSON.parse(fs.readFileSync(f)), save = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 1) + "\n");
      const c = "web/src/generated/contracts.json", t = "web/src/generated/demo.json", contracts = load(c), tables = load(t);
      if (!contracts.deployments[id] || !tables[id]) throw new Error(`No contract or tables for chain ${id} yet.`);
      save(c, { ...contracts, deployments: { [id]: contracts.deployments[id] } });
      save(t, { [id]: tables[id] });
      console.log(`${tables[id].tables.length} demo tables opened so far on ${contracts.deployments[id].app}`);'
    env -u SEED_MNEMONIC VITE_DRIP_URL="$HOSTED_DRIP_URL" npm --prefix web run build
    ;;
  *)
    sed -n '2,10p' "$0" >&2
    exit 1
    ;;
esac
