import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildE, crc16, geohashDecode, geohashEncode, distanceMetres, keyRingFromJwks, localSigner, publicKeyFromSeed,
  utf8, verifyE, z85Decode, z85Encode, b64urlDecode,
} from "../src/index.js";

const v = JSON.parse(readFileSync(new URL("./test-vectors.json", import.meta.url), "utf8"));
const ring = keyRingFromJwks({ keys: [v.jwk] });

describe("SMQR profile E conformance vectors", () => {
  const cases = Object.entries(v as Record<string, unknown>).filter(([, s]) => typeof s === "string" && (s as string).startsWith("0002"));
  for (const [name, payload] of cases) {
    it(`${name} -> ${v.results[name]}`, () => {
      expect(verifyE(payload as string, ring, v.now).result).toBe(v.results[name]);
    });
  }
  it("N5 expired", () => expect(verifyE(v.E2_dynamic, ring, v.N5_expired_at).result).toBe(v.results.N5_expired));
  it("N6 unknown kid", () => expect(verifyE(v.E2_dynamic, {}, v.now).result).toBe(v.results.N6_unknown_kid));
});

describe("building", () => {
  const seed = Uint8Array.from(Buffer.from(v.seed_hex, "hex"));
  it("rebuilds E2 byte-for-byte from the test key", async () => {
    const s = await buildE({
      merchantId: "MRC000123", name: "Kato General Store", city: "Kampala", mcc: "5411", kid: "qp2701",
      exp: 1797163500, nonce: "Hn2c9QxV0aLr7tYb1KmZpw", geohash: geohashEncode(0.3337, 32.5717), amount: "15000", reference: "T1-0042",
    }, localSigner(seed));
    expect(s).toBe(v.E2_dynamic);
  });
  it("public key from seed matches the JWK", () => {
    expect(Buffer.from(publicKeyFromSeed(seed)).equals(Buffer.from(b64urlDecode(v.jwk.x)))).toBe(true);
  });
  it("decodes fields of an accepted code", () => {
    const out = verifyE(v.E2_dynamic, ring, v.now);
    expect(out.code).toMatchObject({ merchantId: "MRC000123", kind: "dynamic", amount: 15000, reference: "T1-0042", kid: "qp2701" });
  });
});

describe("primitives", () => {
  it("CRC check value", () => expect(crc16(utf8("123456789"))).toBe("29B1"));
  it("Z85 round trip and RFC 32 example", () => {
    const b = Uint8Array.from([0x86, 0x4f, 0xd2, 0x6f, 0xb5, 0x59, 0xf7, 0x5b]);
    expect(z85Encode(b)).toBe("HelloWorld");
    expect(Array.from(z85Decode("HelloWorld"))).toEqual(Array.from(b));
  });
  it("geohash round trip and distance", () => {
    const gh = geohashEncode(0.3337, 32.5717);
    const c = geohashDecode(gh);
    expect(distanceMetres(c, { lat: 0.3337, lon: 32.5717 })).toBeLessThan(120);
  });
  it("rejects URLs, garbage and oversize input", () => {
    expect(verifyE("https://evil.example/pay", ring, v.now).result).toBe("REJECT_FORMAT");
    expect(verifyE("x".repeat(600), ring, v.now).result).toBe("REJECT_LENGTH");
  });
  it("ignores private keys inside a JWKS", () => {
    expect(keyRingFromJwks({ keys: [{ ...v.jwk, d: "AAAA" }] })).toEqual({});
  });
});
