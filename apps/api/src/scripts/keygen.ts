/**
 * Prints fresh secrets for a local .env. Never commit the output.
 * Production: create the SMQR signing key inside your KMS instead and publish only its public key.
 */
import { randomBytes } from "node:crypto";
import { publicKeyFromSeed, toJwk } from "@smqr/core";

const seed = randomBytes(32);
const kid = `k${new Date().toISOString().slice(0, 7).replace("-", "")}${randomBytes(2).toString("hex")}`;
console.log(`# generated ${new Date().toISOString()} - keep out of git`);
console.log(`JWT_SECRET=${randomBytes(48).toString("base64")}`);
console.log(`OTP_PEPPER=${randomBytes(48).toString("base64")}`);
console.log(`SMQR_SIGNING_KID=${kid}`);
console.log(`SMQR_SIGNING_SEED_HEX=${seed.toString("hex")}`);
console.log(`USSD_SHARED_SECRET=${randomBytes(32).toString("base64url")}`);
console.error(`public JWK: ${JSON.stringify(toJwk(kid, publicKeyFromSeed(seed)))}`);
