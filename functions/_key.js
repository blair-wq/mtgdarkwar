// Fingerprint of Blair's private key, not the key itself.
const KEY_HASH = "3ce29d554f83338b124edcc528b8673a97a7f70d5b658ab4d526c9367e26f744";
async function fingerprint(request) {
  const given = new TextEncoder().encode(request.headers.get("x-key") || "");
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", given))].map(x => x.toString(16).padStart(2, "0")).join("");
}
export const isBlair = async request => (await fingerprint(request)) === KEY_HASH;
export const sameSite = request => request.headers.get("origin") === new URL(request.url).origin;
