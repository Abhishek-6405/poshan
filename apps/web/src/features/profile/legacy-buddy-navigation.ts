export function legacyBuddyRedirect(hash: string) {
  return { to: hash === "#shop" ? "/profile?studio=1" : "/profile", replace: true };
}
