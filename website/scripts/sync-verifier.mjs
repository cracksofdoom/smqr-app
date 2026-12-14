// Copies the SMQR verifier from packages/smqr into this site, so the site builds on its own
// (outside the monorepo) and runs exactly the verifier the app and API use.
// Run after changing packages/smqr/src: npm run sync-verifier
import { copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const from = join(here, "../../packages/smqr/src");
const to = join(here, "../src/smqr");
if (!existsSync(from)) {
  console.error(`No verifier source at ${from}. Run this inside the smqr-app repository.`);
  process.exit(1);
}
for (const f of ["encoding.ts", "profile-e.ts"]) {
  copyFileSync(join(from, f), join(to, f));
  console.log(`copied ${f}`);
}
