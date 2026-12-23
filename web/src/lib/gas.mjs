// Adds a margin on top of the live gas estimate. Unused gas is not charged.
// Why: on the local chain an FHE call ran out of gas with the plain estimate. The likely cause is
// that the estimate ran on handles that already existed, but that is not confirmed. Measure again
// on testnet and adjust the margin in app.config.json or VITE_GAS_MARGIN_PERCENT.
export async function gasWithMargin(client, call, marginPercent) {
  const estimate = await client.estimateContractGas(call);
  return estimate + (estimate * BigInt(marginPercent)) / 100n;
}
