// ---------------------------------------------------------------------------
// Whether an address is on somebody's private network (fetch-page, AI-004)
// ---------------------------------------------------------------------------
// The server function that fetches a recipe page must not be aimed at the
// network it runs in. Kept here, pure, so it is tested; copied to the edge
// function by scripts/sync-edge-engine.mjs.
// ---------------------------------------------------------------------------

export function privateAddress(ip: string): boolean {
  const v4 = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224 || (a === 198 && (b === 18 || b === 19));
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v6.includes(":")) {
    if (v6 === "::1" || v6 === "::") return true;
    const mapped = v6.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return privateAddress(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v6);
  }
  return false;
}
