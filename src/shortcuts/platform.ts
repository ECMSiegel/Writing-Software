// Which keyboard the writer has, asked every time a key is read or shown. A Mac in Safari or
// Chrome has Mac keys; where the projects live does not matter here.
export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return true;
  const agent = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad/i.test(agent.userAgentData?.platform || agent.platform);
}
