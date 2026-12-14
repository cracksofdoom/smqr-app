/** Geohash encode/decode and great-circle distance, for the till location check. */
const GH = "0123456789bcdefghjkmnpqrstuvwxyz";

export function geohashEncode(lat: number, lon: number, precision = 7): string {
  const la = [-90, 90], lo = [-180, 180];
  let out = "", even = true, bit = 0, ch = 0;
  while (out.length < precision) {
    const r = even ? lo : la, v = even ? lon : lat;
    const mid = (r[0]! + r[1]!) / 2;
    if (v >= mid) { ch = (ch << 1) | 1; r[0] = mid; } else { ch <<= 1; r[1] = mid; }
    even = !even;
    if (++bit === 5) { out += GH[ch]; bit = 0; ch = 0; }
  }
  return out;
}

/** Centre of the geohash cell. */
export function geohashDecode(gh: string): { lat: number; lon: number } {
  const la = [-90, 90], lo = [-180, 180];
  let even = true;
  for (const c of gh) {
    const d = GH.indexOf(c);
    if (d < 0) throw new Error("geohash: bad character");
    for (let b = 4; b >= 0; b--) {
      const r = even ? lo : la;
      const mid = (r[0]! + r[1]!) / 2;
      if ((d >> b) & 1) r[0] = mid; else r[1] = mid;
      even = !even;
    }
  }
  return { lat: (la[0]! + la[1]!) / 2, lon: (lo[0]! + lo[1]!) / 2 };
}

/** Haversine distance in metres. */
export function distanceMetres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
