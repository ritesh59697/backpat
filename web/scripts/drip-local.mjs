// Runs web/api/drip.js on this computer, so the app can be tested on testnet before it is hosted.
// The test wallet pays, unless DRIP_KEY names another. Started by "scripts/testnet.sh app".
import { createServer } from "node:http";
import { toHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import handler from "../api/drip.js";

const { SEED_MNEMONIC, DRIP_PORT, APP_PORT } = process.env;
if (!DRIP_PORT || !APP_PORT) throw new Error("Set DRIP_PORT and APP_PORT (see testnet.env.example).");
process.env.DRIP_KEY ||= toHex(mnemonicToAccount(SEED_MNEMONIC).getHdKey().privateKey);
process.env.DRIP_RPC_URL ||= process.env.BSC_TESTNET_RPC_URL;
const origin = `http://localhost:${APP_PORT}`;

createServer(async (request, reply) => {
  // Only the local app may ask, not any page open in the browser.
  if (request.headers.origin !== origin) return reply.writeHead(403).end();
  reply.setHeader("access-control-allow-origin", origin);
  reply.setHeader("access-control-allow-headers", "content-type");
  if (request.method === "OPTIONS") return reply.writeHead(204).end();
  let text = "";
  for await (const chunk of request) text += chunk;
  let body = {};
  try {
    body = JSON.parse(text || "{}");
  } catch {
    // The handler answers a missing address with its own error.
  }
  const response = {
    status(code) {
      reply.statusCode = code;
      return this;
    },
    json(value) {
      reply.setHeader("content-type", "application/json");
      reply.end(JSON.stringify(value));
    },
  };
  await handler({ method: request.method, headers: request.headers, body }, response);
}).listen(Number(DRIP_PORT), "127.0.0.1", () => console.log(`local gas drip on port ${DRIP_PORT}`));
