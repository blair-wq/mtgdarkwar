// Fingerprints of the private keys, not the keys themselves. The R4 key only opens the list of searches.
const KEY_HASH = "3ce29d554f83338b124edcc528b8673a97a7f70d5b658ab4d526c9367e26f744";
const R4_HASH = "735ab1eb779ae3465f73ab570bf5e43c12f79186fce3525da3930174c1b6b0f0";
async function fingerprint(request) {
  const given = new TextEncoder().encode(request.headers.get("x-key") || "");
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", given))].map(x => x.toString(16).padStart(2, "0")).join("");
}
export const isBlair = async request => (await fingerprint(request)) === KEY_HASH;
export const isR4 = async request => [KEY_HASH, R4_HASH].includes(await fingerprint(request));
export const sameSite = request => request.headers.get("origin") === new URL(request.url).origin;
