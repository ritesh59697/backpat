#!/usr/bin/env bash
# Puts everything on a running local node: Zama's cleartext stack, stand in tokens,
# Backpat and a few demo tables. Start `anvil --block-time 1` first. Needs no keys.
set -euo pipefail
cd "$(dirname "$0")/.."

export ANVIL_RPC_URL="${ANVIL_RPC_URL:-http://127.0.0.1:8545}"

# A plain anvil moves its clock only when a transaction arrives, so time on the page and on the chain drift apart.
if [ "$(cast rpc anvil_getIntervalMining --rpc-url "$ANVIL_RPC_URL" 2>/dev/null)" = "null" ]; then
  echo "Warning: this node does not mine on a timer. Restart it with: anvil --block-time 1" >&2
fi

cd contracts
forge test --match-contract LocalStackTest
# Zama's cleartext contracts call Foundry's cheatcode address, which a plain node leaves empty.
# A contract that only stops lets those calls pass. Local nodes only.
cast rpc anvil_setCode 0x7109709ECfa91a80626fF3989D68f67F5b1DD12D 0x00 --rpc-url "$ANVIL_RPC_URL" >/dev/null
sender="$(cast rpc eth_accounts --rpc-url "$ANVIL_RPC_URL" | node -e 'process.stdin.on("data", (d) => console.log(JSON.parse(d)[0]))')"
forge script script/Deploy.s.sol --rpc-url "$ANVIL_RPC_URL" --broadcast --unlocked --sender "$sender"

cd ../web
node scripts/sync.mjs
VITE_CHAIN_ID=31337 VITE_RPC_URL="$ANVIL_RPC_URL" node scripts/seed.mjs
