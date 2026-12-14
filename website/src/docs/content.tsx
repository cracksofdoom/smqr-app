/**
 * The documentation: how SMQR was researched, designed and built, taught from the project report
 * "Securing QR Code Payment Systems Against Phishing Attacks" (group CS22-3, Makerere University).
 * Each page cites the chapter or appendix it comes from. Results the report still marks "to fill" are
 * described as pending, never as done.
 */
import type { ReactNode } from "react";
import { E2 } from "../lib/code";
import { C, Callout, Cards, Code, H2, H3, Lead, Steps, Table } from "./ui";

export interface DocPage {
  slug: string;
  title: string;
  group: string;
  /** One line, shown under the title and in search. */
  description: string;
  /** Where in the report this comes from. */
  source: string;
  body: () => ReactNode;
}

const REPO = "https://github.com/cracksofdoom/smqr-app";

export const GROUPS = ["Getting started", "The research", "The protocol", "Building the system", "Testing and results"] as const;

export const DOCS: DocPage[] = [
  /* ------------------------------------------------------------------ Getting started */
  {
    slug: "introduction",
    title: "Introduction",
    group: "Getting started",
    description: "What SMQR is, who it protects, and how these docs are organised.",
    source: "Abstract; Chapter 1",
    body: () => (
      <>
        <Lead>
          SMQR, the Signed Merchant QR protocol, makes a merchant's payment code prove who issued it. A wallet checks
          that proof on the phone, before the customer types a PIN, and refuses any code a trusted provider did not
          sign.
        </Lead>
        <p>
          In Uganda, MTN MoMoPay, Airtel Money and bank wallets all accept merchant-presented QR codes. Those codes carry
          no proof of origin. A fraudster can paste a sticker over a shop's code and the customer's wallet will send
          money to the fraudster with no warning. This attack is often called <em>quishing</em>.
        </p>
        <p>
          SMQR keeps the EMV® merchant-presented data format that banks already read, and adds two data objects in the
          unreserved template range: a security template (tag 80) and an Ed25519 signature made by the payment service
          provider (tag 81). Because a fraudster can still register as a merchant and get a validly signed code, SMQR
          also binds every payment to a verified merchant identity.
        </p>
        <H2>What these docs cover</H2>
        <p>
          These pages teach how the solution was built, in the order the project was done: the research that framed the
          problem, the protocol, the system around it, and how it was tested. Each page names the part of the report it
          draws on.
        </p>
        <Cards
          items={[
            { to: "the-problem", title: "The problem", line: "Why a QR code can't say who made it" },
            { to: "threat-model", title: "Threat model", line: "Eight adversaries, STRIDE and security goals" },
            { to: "code-format", title: "Code format", line: "Every tag in a signed EMVCo payload" },
            { to: "verify-offline", title: "Offline verification", line: "The algorithm the wallet runs" },
            { to: "architecture", title: "Architecture", line: "API, worker, app and the shared library" },
            { to: "attack-tests", title: "Attack tests", line: "Twelve tests, one per adversary" },
          ]}
        />
        <H2>Who it is for</H2>
        <Table
          head={["Reader", "Start with"]}
          rows={[
            ["Developers building a compatible verifier", "Code format, Signing, Offline verification, Build a verifier"],
            ["Engineers at a provider or operator", "Online verification, Key management, Payment flows, MarzPay integration"],
            ["Reviewers and examiners", "Method, Threat model, Attack tests, Limitations"],
          ]}
        />
        <Callout tone="info" title="A research project">
          SMQR is a final-year project at Makerere University by group CS22-3, supervised by Dr. Rose Nakibuule. It is not
          a licensed payment service.
        </Callout>
      </>
    ),
  },
  {
    slug: "the-problem",
    title: "The problem",
    group: "Getting started",
    description: "How merchant-presented QR payments work, and why they are open to phishing.",
    source: "Chapter 1, sections 1.1–1.2",
    body: () => (
      <>
        <Lead>A merchant-presented code is a public object. Anyone who can reach the counter can cover it with another.</Lead>
        <H2>Two modes of QR payment</H2>
        <p>EMVCo defines two ways to pay with a QR code:</p>
        <ul>
          <li>
            <strong>Merchant-presented mode (MPM).</strong> The merchant shows a code, on a printed sticker (static) or a
            screen (dynamic). The customer scans it, enters or confirms the amount, and approves.
          </li>
          <li>
            <strong>Consumer-presented mode (CPM).</strong> The customer's app shows a code and the merchant's terminal
            scans it.
          </li>
        </ul>
        <p>
          MPM needs no hardware at the shop, only a sticker, which is why it spread quickly in markets with many small
          traders. SMQR is about MPM.
        </p>
        <H2>Why the code can be swapped</H2>
        <p>
          A QR code is not human-readable, so a customer can't tell two codes apart by looking. Most wallets show the
          payee's name after the scan, but customers under time pressure seldom read it, and a fraudster can register an
          account whose name looks like the merchant's. The FBI warned about tampered payment codes in January 2022 and
          the FTC repeated the warning in December 2023.
        </p>
        <H2>Why today's defences fall short</H2>
        <Table
          head={["Defence", "Where it fails"]}
          rows={[
            ["Inspection: merchants check their stickers often", "A sticker takes seconds to apply. Every customer before the next check loses money."],
            ["Dynamic codes: a new code per sale, on a screen", "Needs a smartphone or terminal. Many Ugandan merchants use only a basic phone and USSD."],
            ["The EMVCo CRC (tag 63)", "Detects accidental damage only. Anyone can recompute it after editing a code."],
          ]}
        />
        <Callout tone="ok" title="The question a wallet should ask">
          Who issued this code, and is it the code of the merchant standing in front of me? Neither defence answers it.
          SMQR is built to.
        </Callout>
        <H2>What a fix must do</H2>
        <ul>
          <li>Work with the code format banks and mobile money operators already read.</li>
          <li>Work for merchants who have no smartphone.</li>
          <li>Handle an attacker who holds a genuine merchant account, because signing alone does not stop them.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "system-at-a-glance",
    title: "The system at a glance",
    group: "Getting started",
    description: "The actors, the parts that were built, and how a payment moves through them.",
    source: "Chapter 4, section 4.1; Chapter 6, section 6.5",
    body: () => (
      <>
        <Lead>One licensed provider signs codes. Wallets verify them. A payment aggregator moves the money.</Lead>
        <H2>Actors</H2>
        <Table
          head={["Actor", "Role"]}
          rows={[
            ["Customer", "Pays by scanning a code in a wallet app, or by entering a merchant code on USSD."],
            ["Merchant", "Receives payments. A “smart merchant” has a smartphone; a “USSD merchant” has only a basic phone."],
            ["Payment service provider", "The licensed party that registers merchants, holds or routes funds and issues signed codes."],
            ["Payment aggregator", "Collects from and pays out to MTN and Airtel wallets for the provider. Here, MarzPay."],
            ["Field agent", "Verifies a merchant's identity and location at registration and installs the printed code."],
            ["Wallet app", "Our app, or an operator app (MTN MoMo, Airtel Money) that adds SMQR verification."],
          ]}
        />
        <H2>What was built</H2>
        <p>The implementation is a monorepo with three parts:</p>
        <ul>
          <li>
            <strong>
              <C>@smqr/core</C>
            </strong>
            : a shared TypeScript library that builds and verifies SMQR codes (Z85, CRC, geohash, key sets). The API and
            the app use the same code, so the two verifiers cannot drift apart.
          </li>
          <li>
            <strong>API and worker</strong>: Fastify 5 on Node.js 22 with PostgreSQL and Redis. The worker processes
            webhooks, sends merchant alerts, runs payouts and reconciles with MarzPay.
          </li>
          <li>
            <strong>Mobile app</strong>: React Native for customers and merchants, with a camera scanner, the offline
            verifier, the “Is this the shop in front of you?” screen and a merchant mode for per-sale codes.
          </li>
        </ul>
        <H2>A payment, end to end</H2>
        <Steps
          items={[
            ["Issue", "The provider signs a code for a till: a printed static code, or a dynamic code per sale."],
            ["Scan and verify offline", "The wallet checks the signature with the provider's public key, with no network call."],
            ["Confirm the shop", "The wallet shows the registered name, till and photo, and warns if the phone is far from the till."],
            ["Verify online", "The provider repeats every check, consumes the code's nonce and checks the merchant's status."],
            ["Collect", "MarzPay asks the customer to approve on their own phone with their mobile money PIN."],
            ["Settle and alert", "A verified webhook, confirmed by a status query, posts the ledger and alerts the merchant."],
          ]}
        />
        <Cards items={[{ to: "architecture", title: "Architecture", line: "The parts in detail, and the stack" }]} />
      </>
    ),
  },

  /* ------------------------------------------------------------------ The research */
  {
    slug: "method",
    title: "Research method",
    group: "The research",
    description: "Design Science Research: building an artefact to solve a practical problem, then evaluating it.",
    source: "Chapter 3",
    body: () => (
      <>
        <Lead>
          The project produces an artefact, a protocol and a system, to solve a practical problem. It follows Design
          Science Research, using the six activities of Peffers et al.
        </Lead>
        <H2>The six activities</H2>
        <Table
          head={["Activity", "What was done", "Chapter"]}
          rows={[
            ["1. Identify the problem", "Literature review, survey and observation of QR payments in Kampala", "1, 2"],
            ["2. Define objectives", "Threat model and security requirements", "4"],
            ["3. Design and develop", "SMQR protocol, system architecture, prototype", "5, 6"],
            ["4. Demonstrate", "Prototype running against the MarzPay sandbox", "6"],
            ["5. Evaluate", "Attack tests, test vectors, performance and usability tests", "7"],
            ["6. Communicate", "The report, the specification and the reference code", "8"],
          ]}
        />
        <H2>Research questions</H2>
        <ol>
          <li>What attacks do merchant-presented QR payment systems face, and which does current practice in Uganda leave open?</li>
          <li>How can a QR code carry verifiable proof of its issuer and merchant while staying EMVCo-compatible?</li>
          <li>What additional controls are needed when the attacker holds a genuine merchant account?</li>
          <li>How effective, fast and usable is such a design in a working prototype?</li>
        </ol>
        <H2>Methods per objective</H2>
        <Table
          head={["Objective", "Method"]}
          rows={[
            ["Study current systems and weaknesses", "Literature review; public warnings and standards; survey; observation; audit of the 2022 prototype"],
            ["Design the protocol and system", "STRIDE threat modelling under a Dolev–Yao network adversary; requirements; UML and data-flow models"],
            ["Implement prototype and reference code", "Incremental TypeScript development; Python reference implementation; automated tests"],
            ["Test and validate", "Attack scenario tests; published test vectors; micro-benchmarks; System Usability Scale study"],
          ]}
        />
        <H2>How the work was run</H2>
        <ul>
          <li>Iterative, two-week increments. Each added one feature end to end: server route, app screen, tests.</li>
          <li>PostgreSQL for all money and code state; Redis for rate limits, short-lived caches and the job queue.</li>
          <li>Payments through the MarzPay API, first in sandbox mode, while direct MTN and Airtel credentials were pending.</li>
        </ul>
        <Callout tone="info">
          Participation in the survey and usability study is voluntary and anonymous, and no real money moves in the
          usability study. Personal data is handled under Uganda's Data Protection and Privacy Act, 2019.
        </Callout>
      </>
    ),
  },
  {
    slug: "literature",
    title: "What came before",
    group: "The research",
    description: "QR standards, national deployments, known attacks and the defences proposed so far.",
    source: "Chapter 2",
    body: () => (
      <>
        <Lead>The literature showed three gaps, and SMQR is designed to close all three.</Lead>
        <H2>The EMVCo format</H2>
        <p>
          EMVCo's merchant-presented specification defines the format most national schemes use. A payload is a string
          of data objects, each a two-digit ID, a two-digit length and a value (TLV), at most 99 characters per value.
          Nothing in it proves who created a code; authenticity is left to each scheme.
        </p>
        <Table
          head={["ID", "Meaning"]}
          rows={[
            ["00", "Payload format indicator, always “01”"],
            ["01", "Point of initiation: “11” static, “12” dynamic"],
            ["26–51", "Merchant account templates; sub-ID 00 is the scheme's globally unique identifier"],
            ["52, 53, 54", "Merchant category code, currency (“800” for UGX), amount"],
            ["58, 59, 60", "Country, merchant name, city"],
            ["62", "Additional data: bill number, reference label, terminal label"],
            ["63", "CRC-16 over the whole payload, always last"],
            ["80–99", "Unreserved templates, free for a scheme to use"],
          ]}
        />
        <H2>National deployments</H2>
        <p>
          Brazil's Pix is the closest design. It follows EMVCo and, for dynamic codes, puts a URL in the code that points
          to a payload signed by the receiving institution. That needs an online fetch before the payment screen. SMQR
          signs the code itself, so a wallet can verify it offline first.
        </p>
        <H2>Known attacks</H2>
        <Table
          head={["Attack", "What happens"]}
          rows={[
            ["Sticker overlay", "A code for the attacker's account is placed over the merchant's."],
            ["Malicious link (quishing)", "The code opens a page that steals wallet PINs or card data."],
            ["Amount or payee tampering", "A code is decoded, edited and re-encoded with a valid CRC."],
            ["Replay", "A captured dynamic code is used again."],
            ["Look-alike merchant", "The attacker registers a genuine merchant account with a similar name."],
            ["Reader exploitation", "Malformed content triggers bugs in the scanning app."],
            ["Network interception", "Traffic between app and server is read or changed."],
          ]}
        />
        <H2>Why encryption is the wrong tool</H2>
        <p>
          Earlier academic designs encrypt QR content. Encryption hides data but does not prove who created it: if the
          encryption key is public, anyone can produce a valid ciphertext. The project's own 2022 prototype made this
          mistake. The right tool for origin is a digital signature: only the private-key holder can create one, and
          anyone with the public key can check it.
        </p>
        <p>
          Ed25519 was chosen for its speed, short 64-byte signatures and resistance to implementation mistakes such as
          weak random numbers. NIST approved EdDSA in FIPS 186-5 in 2023.
        </p>
        <H2>The gap</H2>
        <ol>
          <li>The EMVCo format has no built-in proof of origin.</li>
          <li>Published designs either encrypt (which proves nothing) or use formats existing wallets can't read.</li>
          <li>None addresses the attacker with a genuine merchant account, or the merchant with only a basic phone.</li>
        </ol>
      </>
    ),
  },
  {
    slug: "threat-model",
    title: "Threat model",
    group: "The research",
    description: "Assets, trust assumptions, eight adversary types and a STRIDE analysis.",
    source: "Chapter 4, sections 4.1–4.3",
    body: () => (
      <>
        <Lead>
          The design starts from who can attack and how. The network attacker follows Dolev–Yao: they can read, drop,
          replay and modify messages, but can't break the cryptography.
        </Lead>
        <H2>Assets</H2>
        <p>
          Customer funds; merchant revenue; the provider's signing keys; the merchant registry (identities, payout
          accounts, till locations); and the trust customers place in the payment channel.
        </p>
        <H2>Trust assumptions</H2>
        <Table
          head={["", "Assumption"]}
          rows={[
            ["T1", "Signing keys live in an HSM or cloud KMS and are never exported."],
            ["T2", "The customer's phone and wallet are not compromised by malware."],
            ["T3", "The wallet gets the provider's public keys over an authenticated channel."],
            ["T4", "Field agents follow the registration procedure. Insider fraud remains a residual risk."],
          ]}
        />
        <H2>Adversaries</H2>
        <Table
          head={["ID", "Adversary", "Capability"]}
          rows={[
            ["A1", "Sticker forger", "Prints any QR code and places it over a merchant's code."],
            ["A2", "Look-alike merchant", "Registers a genuine account, gets a validly signed code, places it over another merchant's."],
            ["A3", "Tamperer", "Changes payee, amount or currency in a genuine code and recomputes the CRC."],
            ["A4", "Replayer", "Photographs a genuine dynamic code and presents it again."],
            ["A5", "Link phisher", "Places a code that opens a phishing page."],
            ["A6", "Network attacker", "Controls the network between wallet, merchant device and provider."],
            ["A7", "Key thief", "Steals key material or database contents from a careless deployment."],
            ["A8", "Dishonest merchant", "Denies receiving a payment, or issues codes for amounts the customer didn't agree to."],
          ]}
        />
        <Callout tone="warn" title="The attacker signing can't stop">
          A2 holds a real, validly signed code. A signature only proves the provider issued the code to <em>some</em>{" "}
          merchant. Stopping A2 needs the merchant-binding controls, not cryptography.
        </Callout>
        <H2>STRIDE</H2>
        <Table
          head={["Category", "Threat", "By"]}
          rows={[
            ["Spoofing", "A forged code poses as the merchant's code", "A1, A2"],
            ["Tampering", "Payee, amount or currency changed in a genuine code", "A3"],
            ["Tampering", "A request changed in transit", "A6"],
            ["Repudiation", "Merchant denies receipt; customer denies payment", "A8"],
            ["Information disclosure", "Payout number exposed in the code; database leak", "A7"],
            ["Denial of service", "Flood of verification requests; mass sticker vandalism", "A1, A6"],
            ["Elevation of privilege", "An unauthenticated endpoint credits balances", "A7"],
          ]}
        />
      </>
    ),
  },
  {
    slug: "requirements",
    title: "Goals and requirements",
    group: "The research",
    description: "Seven security goals, and the functional and non-functional requirements that follow from them.",
    source: "Chapter 4, sections 4.4–4.5",
    body: () => (
      <>
        <Lead>Each goal names the adversaries it defeats. Each requirement traces back to a goal.</Lead>
        <H2>Security goals</H2>
        <Table
          head={["Goal", "Meaning", "Against"]}
          rows={[
            ["G1 Origin authenticity", "A wallet accepts only codes issued by a provider it trusts.", "A1, A5"],
            ["G2 Integrity", "Any change to a signed field is detected.", "A3"],
            ["G3 Freshness", "A dynamic code is accepted at most once, and only before it expires.", "A4"],
            ["G4 Merchant binding", "The customer sees, and the system checks, that the payee is the merchant at the counter.", "A2"],
            ["G5 Detection and recovery", "A diversion is detected quickly and its damage is limited.", "A2, A8"],
            ["G6 Channel security", "All traffic is authenticated and encrypted.", "A6"],
            ["G7 Key and data protection", "Keys and personal data are protected and rotatable.", "A7"],
          ]}
        />
        <H2>Functional requirements</H2>
        <H3>Provider</H3>
        <ul>
          <li>Register merchants only after an agent verifies identity, photographs the premises and records the till location.</li>
          <li>Issue signed static codes per till, and dynamic codes bound to one amount, one reference and a short expiry.</li>
          <li>Verify every code it receives, and mark dynamic codes used atomically with the payment.</li>
          <li>Notify the merchant of every payment in real time: push for smart merchants, SMS for USSD merchants.</li>
          <li>Let customers report a “wrong shop”, and hold payouts of new merchants for a review period.</li>
          <li>Publish public keys as a signed key set, and support rotation.</li>
        </ul>
        <H3>Wallet</H3>
        <ul>
          <li>Verify a scanned code offline before showing the payment screen.</li>
          <li>Show the verified name, till label and photo, and ask the customer to confirm the shop.</li>
          <li>Warn when the phone is far from the till's registered location.</li>
          <li>Never open web links from payment codes; warn clearly on unsigned codes.</li>
        </ul>
        <H3>Merchant</H3>
        <ul>
          <li>A smart merchant can create a dynamic code per sale and see its status and incoming payments.</li>
          <li>A USSD merchant can receive payments to a printed code, get an SMS per payment, and check payments by USSD.</li>
        </ul>
        <H2>Non-functional requirements</H2>
        <Table
          head={["Area", "Requirement"]}
          rows={[
            ["Security", "TLS 1.3, or 1.2 with forward-secret AEAD suites. Keys in an HSM or KMS. No secret in source code."],
            ["Compatibility", "Codes parse as valid EMVCo merchant-presented payloads."],
            ["Payload size", "A static code fits in QR version 15 or lower at level M, so it prints legibly at 3 cm."],
            ["Consistency", "Balance changes use transactions and idempotency keys: nothing applied twice or half-applied."],
            ["Privacy", "The code carries no payout phone or account number; the provider resolves these server-side."],
            ["Usability", "A genuine payment takes no more steps than today; warnings in plain English and Luganda."],
          ]}
        />
      </>
    ),
  },

  /* ------------------------------------------------------------------ The protocol */
  {
    slug: "design-principles",
    title: "Design principles",
    group: "The protocol",
    description: "Six rules that every other decision in SMQR follows from.",
    source: "Chapter 5, section 5.1",
    body: () => (
      <>
        <Lead>If you remember one page, remember this one. Every later choice is one of these rules applied.</Lead>
        <Steps
          items={[
            ["The provider signs, not the merchant", "Only the licensed provider, which verified the merchant, can vouch for the link between a code and a payout account. Merchants hold no keys, so a USSD merchant can take part."],
            ["Sign inside the standard", "The signature lives in EMVCo unreserved templates, so the code is still a valid EMVCo payload and existing parsers read it."],
            ["Offline first, online authoritative", "The wallet checks the signature without a network call and can reject a forgery at once. The provider checks again, plus single use and merchant status, before moving money."],
            ["Signatures prove origin, not intent", "A valid signature only shows the provider issued the code to some merchant. Separate controls show it is the merchant at this counter."],
            ["No payout details in the code", "The code carries an opaque merchant ID. The provider maps it to a payout account an attacker can't read or change."],
            ["Fail closed", "Any parsing or verification error stops the payment. There is no “continue anyway” for unsigned or invalid codes."],
          ]}
        />
      </>
    ),
  },
  {
    slug: "code-format",
    title: "Code format",
    group: "The protocol",
    description: "Every object in an SMQR payload (profile E), and the EMVCo limits that shaped it.",
    source: "Chapter 5, section 5.2; Appendix A.1",
    body: () => (
      <>
        <Lead>
          An SMQR code is an EMVCo merchant-presented payload with two extra templates, 80 and 81, placed immediately
          before the CRC.
        </Lead>
        <H2>Payload objects</H2>
        <Table
          head={["ID", "Sub", "Content", "Rule"]}
          rows={[
            ["00", "", "“01”", "Mandatory, first"],
            ["01", "", "“11” static, “12” dynamic", "Mandatory"],
            ["26", "00", "Provider GUI, reverse domain, e.g. “ug.qpay”", "Mandatory"],
            ["", "01", "Opaque merchant ID", "Mandatory"],
            ["52", "", "Merchant category code", "Mandatory"],
            ["53", "", "“800” (UGX)", "Mandatory"],
            ["54", "", "Amount, digits only, ≥ 1", "Dynamic only; absent if static"],
            ["58, 59, 60", "", "“UG”, registered name, city", "Mandatory"],
            ["62", "05", "Reference label: unique sale reference", "Mandatory if dynamic"],
            ["", "07", "Terminal label: till ID", "Optional"],
            ["80", "00", "GUI (same as 26/00)", "Mandatory"],
            ["", "01", "Protocol version, “1”", "Mandatory"],
            ["", "02", "Key ID (kid) of the signing key", "Mandatory"],
            ["", "03", "Expiry, Unix seconds", "Mandatory"],
            ["", "04", "Nonce: 16 random bytes, base64url (22 chars)", "Mandatory"],
            ["", "05", "Geohash of the till, 7 chars (≈150 m cell)", "Mandatory"],
            ["81", "00", "GUI", "Mandatory, second last"],
            ["", "01", "Ed25519 signature, Z85 (80 chars)", "Mandatory"],
            ["63", "", "CRC-16/CCITT-FALSE, 4 hex digits", "Mandatory, last"],
          ]}
        />
        <H2>Three details forced by EMVCo</H2>
        <H3>The GUI</H3>
        <p>
          EMVCo requires sub-ID 00 of templates 26 and 80–99 to be a globally unique identifier. SMQR uses a reverse
          domain the provider owns, and requires the same GUI in 26, 80 and 81.
        </p>
        <H3>Why Z85, not base64</H3>
        <p>
          Each value is at most 99 characters. A 64-byte signature in base64url is 86 characters, which with the GUI
          would push template 81 past 99. Z85 encodes it in 80, so template 81 is 95 characters long.
        </p>
        <H3>Amounts</H3>
        <p>
          The amount is digits only: no sign, no decimal point, no leading zero, since UGX has no minor unit. This
          blocks the negative-amount attack found in the 2022 prototype.
        </p>
        <H2>A real code</H2>
        <p>
          Test vector E2 is a dynamic code for UGX 15,000, signed with the published test key. The static counterpart is
          282 characters, the dynamic one 306; both fit QR version 12 at level M.
        </p>
        <Code title="Vector E2 (one line, wrapped for reading)">{E2}</Code>
        <Cards items={[{ to: "signing", title: "Signing", line: "What exactly the signature covers" }]} />
      </>
    ),
  },
  {
    slug: "signing",
    title: "Signing",
    group: "The protocol",
    description: "What the provider signs, the domain tag, and the IssueCode algorithm.",
    source: "Chapter 5, section 5.3; Appendix A.2",
    body: () => (
      <>
        <Lead>The signature covers every character before object 81. There is no unsigned field left to change.</Lead>
        <H2>The signed message</H2>
        <p>
          Let <C>B</C> be the UTF-8 bytes of every payload character from ID 00 up to, but not including, ID 81. Let{" "}
          <C>D</C> be the 8-byte domain tag <C>"SMQR-E1"</C> followed by a zero byte. The signature is pure Ed25519 (RFC
          8032) over <C>D ‖ B</C> with the private key named by <C>80/02</C>.
        </p>
        <Code title="Signed message" lang="text">{`D = 53 4D 51 52 2D 45 31 00     ("SMQR-E1" + 0x00)
σ = Ed25519.Sign(sk, D ‖ B)`}</Code>
        <Callout tone="ok" title="Why a domain tag">
          It stops a signature made for another purpose from being reused as an SMQR signature, and the reverse.
        </Callout>
        <H2>IssueCode</H2>
        <Code title="Algorithm 1: IssueCode (provider)" lang="text">{`input:  merchant m, till t, mode ∈ {static, dynamic}, amount a, reference r
output: payload S

if m.status ≠ Active or t ∉ m.tills: return error
n ← 16 bytes from a cryptographically secure RNG
if mode = dynamic:
    exp ← now + 120;  record (n, r, a, m, exp) as Unused
else:
    exp ← key expiry date
B ← TLV(00..62) ‖ TLV(80: GUI, "1", kid, exp, base64url(n), t.geohash)
σ ← HSM.Sign(kid, D ‖ B)
S ← B ‖ TLV(81: GUI, Z85(σ)) ‖ "6304"
return S ‖ CRC16(S)`}</Code>
        <H2>The CRC</H2>
        <p>
          Object 63 is CRC-16/CCITT-FALSE (polynomial 0x1021, initial 0xFFFF, no reflection, no final XOR) over the
          payload up to and including <C>"6304"</C>, as four upper-case hex digits. The check value of{" "}
          <C>"123456789"</C> is <C>29B1</C>. The CRC catches damaged scans; the signature catches everything else.
        </p>
        <Callout tone="warn">
          Signing keys must be generated and used inside an HSM or KMS, and must never be stored in application code,
          config files or source repositories.
        </Callout>
      </>
    ),
  },
  {
    slug: "verify-offline",
    title: "Offline verification",
    group: "The protocol",
    description: "Algorithm 2: the checks a wallet runs, in order, before any payment screen appears.",
    source: "Chapter 5, section 5.4.1; Appendix A.3",
    body: () => (
      <>
        <Lead>
          The wallet needs only the provider's public keys. It rejects on the first failing check, and never offers to
          continue after a rejection.
        </Lead>
        <H2>The algorithm</H2>
        <Code title="Algorithm 2: VerifyOffline (wallet)" lang="text">{`input:  payload S, trusted key set K, current time now
output: Accept with parsed fields, or a Reject reason

1  if |S| > 512                                  → REJECT_LENGTH
2  parse TLV; fails, repeated ID, or 00 not first → REJECT_FORMAT
3  last object ≠ 63, or CRC mismatch              → REJECT_CRC
4  second-last object ≠ 81                        → REJECT_UNSIGNED
5  GUIs in 26/80/81 differ or unknown, 80/01 ≠ "1" → REJECT_FORMAT
6  pk ← K[80/02]; missing or revoked              → REJECT_UNKNOWN_KID
7  B ← prefix of S before object 81
8  Ed25519.Verify(pk, Z85Decode(81/01), D ‖ B) fails → REJECT_SIGNATURE
9  now > 80/03                                    → REJECT_EXPIRED
10 01 ∉ {11,12}; dynamic without 54 or 62/05;
   static with 54                                 → REJECT_FORMAT
11 54 present and not ^[1-9][0-9]{0,12}$          → REJECT_AMOUNT
12 Accept`}</Code>
        <H2>Why the order matters</H2>
        <p>
          The signature is checked before the wallet acts on any field, so an attacker can't use an unsigned field to
          steer the app. The CRC comes first only because it is cheap and catches damaged scans.
        </p>
        <H2>Rules for wallets</H2>
        <ul>
          <li>Return one of the eight named reasons, and reject on the first failure.</li>
          <li>Never offer to continue a payment after a rejection.</li>
          <li>Never open a URL found in a payment code.</li>
          <li>A conforming verifier returns the expected result for every published test vector.</li>
        </ul>
        <Callout tone="info" title="Try it">
          The website's <a href="../try/">Try it</a> page runs this exact verifier in your browser on vector E2.
        </Callout>
      </>
    ),
  },
  {
    slug: "verify-online",
    title: "Online verification",
    group: "The protocol",
    description: "What the provider checks again before it moves any money.",
    source: "Chapter 5, section 5.4.2; Appendix A.3",
    body: () => (
      <>
        <Lead>
          Offline verification lets the wallet refuse a forgery instantly. The provider's check is the one that counts.
        </Lead>
        <p>The wallet sends the full payload, the customer's ID and an idempotency key. The provider then:</p>
        <Steps
          items={[
            ["Repeats Algorithm 2", "With its own clock and its own key list."],
            ["Loads the merchant", "Rejects if the merchant is suspended or the till is unknown."],
            ["Consumes the nonce", "For a dynamic code, in one transaction, flips the nonce from Unused to Used and creates the payment. Already Used means replay."],
            ["Checks the amount", "It must equal the amount recorded at issue time."],
            ["Applies risk rules", "Then asks the aggregator to collect from the customer's wallet."],
            ["Posts the ledger", "Only when a verified webhook and a status query both confirm the collection, using the idempotency key so a retry never pays twice."],
          ]}
        />
        <Cards items={[{ to: "atomic-commit", title: "Atomic payment commit", line: "The SQL that makes a code pay once" }]} />
      </>
    ),
  },
  {
    slug: "key-management",
    title: "Key management",
    group: "The protocol",
    description: "Generation, distribution, rotation and revocation of signing keys.",
    source: "Chapter 5, section 5.5; Appendix A.4",
    body: () => (
      <>
        <Lead>Key handling follows NIST SP 800-57. The application never holds a private key; it asks the HSM to sign.</Lead>
        <Table
          head={["Stage", "Rule"]}
          rows={[
            ["Generation and storage", "Keys are generated inside an HSM or cloud KMS and never leave it."],
            ["Identification", "Each key has a short key ID, carried in 80/02. Wallets index trusted keys by ID."],
            ["Distribution", "Public keys are published as a JSON Web Key Set (kty “OKP”, crv “Ed25519”), signed by a root key built into the wallet. Wallets refresh it over TLS daily."],
            ["Rotation", "A new signing key every 12 months. Old static codes stay valid until expiry; agents replace stickers on a rolling schedule. Dynamic codes always use the newest key."],
            ["Revocation", "A suspected-stolen key is removed from the key set at once. The server rejects it immediately; wallets at their next refresh."],
            ["No secrets in code", "Database credentials and API keys come from a secret manager at run time."],
          ]}
        />
        <Callout tone="warn" title="Learned the hard way">
          The 2022 prototype committed its database password, MoMo sandbox keys and JWT signing key to a public
          repository. See <a href="#/prototype-audit">the audit</a>.
        </Callout>
      </>
    ),
  },
  {
    slug: "merchant-binding",
    title: "Merchant binding",
    group: "The protocol",
    description: "Five layered controls against the look-alike merchant, whom a signature cannot stop.",
    source: "Chapter 5, section 5.6",
    body: () => (
      <>
        <Lead>
          A signature defeats the forger, the tamperer and the link phisher, but not the look-alike merchant. These five
          controls each make that attack harder, or make it fail sooner.
        </Lead>
        <Steps
          items={[
            ["Verified identity on the confirm screen", "After verification the wallet shows the registered name, till label and the shopfront photo the field agent took, and asks: “Is this the shop in front of you?” The name comes from the provider's registry, not from the code alone."],
            ["Location check", "The signed geohash (80/05) records where the till is. If the phone is more than about 150 m away, the wallet warns. A sticker moved from elsewhere triggers it."],
            ["Dynamic codes for smart merchants", "A new code per sale that expires after 120 seconds and works once. A sticker can't imitate it, and an old photo of it is rejected."],
            ["Real-time merchant alerts", "Every payment triggers a push or an SMS. A merchant who doesn't get an expected alert knows at once the code was swapped."],
            ["Damage limits", "New merchants have payouts held and lower daily limits. A customer's “Wrong shop” report freezes the payee's pending balance."],
          ]}
        />
        <Callout tone="ok" title="The effect">
          Together these turn A2 from a silent, repeatable theft into a noisy attack that needs a verified identity and a
          location near the victim, and that is likely to be caught within minutes.
        </Callout>
        <Callout tone="info">The 150 m radius and 120-second expiry are design estimates that need calibration with field data.</Callout>
      </>
    ),
  },

  /* ------------------------------------------------------------------ Building the system */
  {
    slug: "architecture",
    title: "Architecture",
    group: "Building the system",
    description: "The parts of the implementation, the technology stack and the rules enforced in code.",
    source: "Chapter 6, sections 6.2, 6.5, 6.7",
    body: () => (
      <>
        <Lead>The system was rebuilt from scratch as a monorepo, so the API and the app share one verifier.</Lead>
        <H2>Components</H2>
        <Code title="Target architecture" lang="text">{`Customer wallet (React Native, offline verifier) ─┐
Merchant app (React Native)                       ├─ TLS 1.3 ─▶ API server (Node.js, TypeScript)
USSD / SMS gateway (basic-phone merchants)        ┘              ├ code issuer
                                                                 ├ verifier + nonce store
                                                                 ├ payments + ledger
                                                                 └ alerts + risk
                         HSM / KMS (Ed25519) · PostgreSQL (source of truth)
                         Redis (rate limits, cache, jobs) · secret manager · MarzPay (MTN, Airtel)`}</Code>
        <H2>Technology stack</H2>
        <Table
          head={["Layer", "Choice and reason"]}
          rows={[
            ["API server", "Node.js, TypeScript strict mode, Fastify; schema validation at every route; phone login with SMS one-time password"],
            ["Database", "PostgreSQL: transactions, unique constraints for nonces and idempotency keys, double-entry ledger"],
            ["Cache and queue", "Redis for rate limits and caches; BullMQ queues for webhooks, merchant alerts and payouts"],
            ["Mobile app", "React Native CLI (no Expo); vision-camera scanner; Firebase Cloud Messaging; @noble/curves verifier; tokens in Keychain and Keystore"],
            ["Payments", "A provider interface with a MarzPay implementation, and stubs for direct MTN MoMo and Airtel Money"],
            ["Signing", "Ed25519 in a KMS in production; a local key file only in development"],
          ]}
        />
        <H2>Rules enforced in code</H2>
        <ul>
          <li>A single SQL <C>UPDATE</C> consumes a code's nonce, so a code pays at most once even under concurrency.</li>
          <li>The ledger is double-entry in whole UGX. A deferred trigger rejects any unbalanced posting; rows can't be updated or deleted.</li>
          <li>Static stickers carry no amount, expire after 365 days, have a lower per-payment cap, and a new sticker revokes the old one.</li>
          <li>During their first 30 days, new merchants can't withdraw a payment until 24 hours after it settles.</li>
          <li>USSD merchants can request a 6-digit sale code by SMS, valid for 5 minutes and usable once.</li>
          <li>Production refuses to start with the test payment provider, console SMS, or a signing key outside a KMS.</li>
        </ul>
        <p>
          The source is on <a href={REPO} rel="noopener">GitHub</a>.
        </p>
      </>
    ),
  },
  {
    slug: "payment-flows",
    title: "Payment flows",
    group: "Building the system",
    description: "Dynamic codes, static codes, USSD merchants and customers without smartphones.",
    source: "Chapter 5, section 5.7",
    body: () => (
      <>
        <Lead>Three merchant situations, one protocol.</Lead>
        <H2>Dynamic code, smart merchant</H2>
        <Code title="Sequence of a dynamic-code payment" lang="text">{`Merchant app  → Provider   1. new sale, amount
Provider      → Merchant   2. signed dynamic code
Customer scans             3. merchant shows the code
Wallet                     4. VerifyOffline; show verified name, photo, distance check
Wallet        → Provider   5. payload, PIN approval, idempotency key
Provider                   6. verify, mark nonce used, check amount and risk
Provider      → MarzPay    7. collect-money
MarzPay       → Provider   8. signed webhook
Provider      → Wallet     9. receipt
Provider      → Merchant  10. payment alert`}</Code>
        <H2>Static code</H2>
        <p>
          A field agent installs a printed static code at registration. The customer scans it, sees the merchant's
          identity and types the amount. The provider verifies, collects and alerts the merchant.
        </p>
        <Callout tone="ok" title="For a USSD merchant">
          The SMS alert is the main defence: a missing SMS after a sale means the code was replaced. For extra assurance,
          the merchant's USSD menu can issue a 6-digit one-time code, valid for 5 minutes, that the customer types after
          scanning.
        </Callout>
        <H2>Customers without smartphones</H2>
        <p>
          They pay by entering the merchant ID on USSD. There is no QR code to forge, but the USSD confirmation must still
          show the verified merchant name.
        </p>
        <H2>Static codes and replay</H2>
        <p>
          A static code is reusable by design, since the customer enters the amount. Copying one gains an attacker
          nothing, because payments still go to the genuine merchant; moving it triggers the location warning.
        </p>
      </>
    ),
  },
  {
    slug: "atomic-commit",
    title: "Atomic payment commit",
    group: "Building the system",
    description: "The transaction that makes a dynamic code pay at most once.",
    source: "Chapter 6, section 6.6",
    body: () => (
      <>
        <Lead>
          The nonce is claimed in the same transaction that creates the payment. Under concurrent requests, at most one
          commits.
        </Lead>
        <Code title="Provider online step (PostgreSQL)" lang="sql">{`BEGIN;
-- 1. Claim the nonce. Zero rows updated means replay or expiry.
UPDATE issued_code
   SET state = 'used', used_at = now()
 WHERE nonce = $1 AND state = 'unused' AND expiry > now()
RETURNING merchant_id, amount;

-- 2. Create the payment; idempotency_key is UNIQUE, so a retry fails here.
INSERT INTO payment (idempotency_key, nonce, customer_id, merchant_id, amount, state)
VALUES ($2, $1, $3, $4, $5, 'pending');
COMMIT;

-- 3. Call MarzPay POST /collect-money outside the transaction,
--    with reference = idempotency_key.
-- 4. On a verified collection.completed webhook, confirmed by
--    GET /transactions/{uuid}, post double-entry ledger rows in one transaction.`}</Code>
        <H2>Why it works</H2>
        <p>
          A replayed dynamic code passes offline checks until it expires. Online, the conditional <C>UPDATE</C> only
          matches an unused row, so a second request finds zero rows and is refused. In testing, four concurrent requests
          for one code produced exactly one payment and one MarzPay call.
        </p>
        <Callout tone="info">The external call happens outside the transaction, so a slow provider never holds a database lock.</Callout>
      </>
    ),
  },
  {
    slug: "marzpay",
    title: "MarzPay integration",
    group: "Building the system",
    description: "Collecting from MTN and Airtel wallets, and verifying payment webhooks.",
    source: "Chapter 5, section 5.8; Chapter 6, section 6.8",
    body: () => (
      <>
        <Lead>
          SMQR separates who vouches for a code (the provider, by signing) from who moves the money (a payment network).
          The second can change without touching the code format.
        </Lead>
        <H2>Rules of the integration</H2>
        <Table
          head={["Concern", "Rule"]}
          rows={[
            ["Collection", "POST /collect-money with the amount in whole UGX, the customer's E.164 number and a UUID v4 reference. MarzPay detects MTN or Airtel; the customer approves with their PIN."],
            ["Idempotency", "The reference is the payment's idempotency key. A retry with the same reference can't charge twice."],
            ["Credentials", "HTTP Basic auth with an API key and secret, only in the secret manager; sandbox and live keys kept apart."],
            ["Signed webhooks", "HMAC-SHA256 over {timestamp}.{raw body}, compared in constant time; timestamps older than five minutes rejected."],
            ["At-least-once delivery", "The handler deduplicates on the transaction reference before posting ledger entries."],
            ["Defence in depth", "Before crediting, GET /transactions/{uuid} confirms the result. A forged webhook alone credits no one."],
            ["Payouts", "POST /send-money, allowed only from a whitelisted server IP."],
          ]}
        />
        <H2>Verifying a webhook</H2>
        <p>Use the raw request body: re-serialised JSON can differ byte for byte from what was signed.</p>
        <Code title="webhook.ts" lang="ts">{`import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyMarzPayWebhook(raw: Buffer, sigHeader: string,
    tsHeader: string, secret: string, nowSec: number): boolean {
  const ts = Number(tsHeader);
  if (!Number.isInteger(ts) || Math.abs(nowSec - ts) > 300) return false;
  const expected = createHmac("sha256", secret)
    .update(\`\${tsHeader}.\`).update(raw).digest("hex");
  const given = sigHeader.startsWith("v1=") ? sigHeader.slice(3) : "";
  const a = Buffer.from(expected, "hex"), b = Buffer.from(given, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}`}</Code>
        <H2>Routes to the operator apps</H2>
        <ol>
          <li>
            <strong>Own wallet over a payment API</strong>: the route this implementation takes, today through MarzPay.
          </li>
          <li>
            <strong>Verifier SDK in operator apps</strong>: MTN MoMo or Airtel Money add Algorithm 2 to their scanner.
            Their parser already reads SMQR codes.
          </li>
          <li>
            <strong>Scheme-level adoption</strong>: a national switch or Bank of Uganda adopts signed codes, as Brazil did
            for Pix.
          </li>
        </ol>
      </>
    ),
  },
  {
    slug: "data-model",
    title: "Data model",
    group: "Building the system",
    description: "The main entities. Money is always an integer number of UGX.",
    source: "Chapter 5, section 5.9",
    body: () => (
      <>
        <Lead>Monetary values are integers in UGX. Payout accounts are encrypted and never appear in a code.</Lead>
        <Table
          head={["Entity", "Key attributes"]}
          rows={[
            ["Merchant", "Merchant ID, legal and display name, category code, status, payout account (encrypted), registration date, verifying agent"],
            ["Till", "Till ID, merchant ID, label, geohash, photo reference, status"],
            ["SigningKey", "Key ID, HSM key reference, public key, valid from, valid to, status"],
            ["IssuedCode", "Nonce, merchant ID, till ID, mode, amount, reference, expiry, state (unused, used, expired)"],
            ["Payment", "Payment ID, idempotency key (the MarzPay reference), nonce, customer ID, merchant ID, amount, state, MarzPay UUID"],
            ["LedgerEntry", "Entry ID, payment ID, account, debit, credit, timestamp (double-entry)"],
            ["Alert", "Payment ID, channel (push or SMS), delivery state"],
            ["Report", "Payment ID, reporter, type (wrong shop), state"],
          ]}
        />
        <H2>Transport security</H2>
        <p>
          All client–server and server–operator traffic uses TLS 1.3, or TLS 1.2 with ECDHE and AEAD suites. SSL 3.0 and
          TLS 1.0–1.1 are disabled, and the wallet pins the provider's key or certificate authority. This replaces the
          “SSLv3” requirement in the original 2022 report, which would have exposed traffic to POODLE.
        </p>
      </>
    ),
  },
  {
    slug: "build-a-verifier",
    title: "Build a verifier",
    group: "Building the system",
    description: "Implement SMQR in any language, and know when you are done.",
    source: "Chapter 6, section 6.9; Appendix B",
    body: () => (
      <>
        <Lead>You are done when your verifier returns the expected result for every published test vector.</Lead>
        <H2>What the project provides</H2>
        <ul>
          <li>A normative specification with exact byte-level rules (Appendix A of the report).</li>
          <li>A Python reference implementation that builds and verifies codes.</li>
          <li>Eleven test vectors: two valid codes and nine invalid ones, each with its expected result.</li>
          <li>An independent Node.js verifier written separately from the Python code, using only the standard crypto module.</li>
        </ul>
        <H2>Ed25519 by language</H2>
        <Table
          head={["Language", "Library"]}
          rows={[
            ["Java / Kotlin (Android)", <>JDK 15+ <C>Signature.getInstance("Ed25519")</C>; Bouncy Castle for older Android</>],
            ["Swift (iOS)", <C>CryptoKit Curve25519.Signing</C>],
            ["JavaScript / TypeScript", <>Node.js <C>crypto.verify</C>; <C>@noble/curves</C> in React Native</>],
            ["Python", <C>cryptography (Ed25519PublicKey)</C>],
            ["Go", <C>crypto/ed25519</C>],
            ["C# (.NET)", "NSec or Bouncy Castle"],
            ["C / C++", <C>libsodium crypto_sign_verify_detached</C>],
            ["PHP", <C>sodium_crypto_sign_verify_detached</C>],
          ]}
        />
        <H2>Test key</H2>
        <Code title="Appendix B.1 — test parameters (never use for real payments)" lang="text">{`GUI        : ug.qpay
Key ID     : qp2701
Public key : X1fJtG34OAMJj_G_NJ0xYQonKjZRxOgAocQ10PsGBsI   (JWK x, base64url)
"now"      : 1797163300                                    (Unix seconds)`}</Code>
        <Steps
          items={[
            ["Parse", "Implement the TLV parser and CRC-16/CCITT-FALSE; check 29B1 for “123456789”."],
            ["Decode", "Implement Z85 decoding for the 80-character signature."],
            ["Verify", "Build D ‖ B and call your library's Ed25519 verify."],
            ["Check fields", "Expiry, mode rules and the amount pattern, in the order of Algorithm 2."],
            ["Run the vectors", "All eleven must return the expected result."],
          ]}
        />
        <Cards items={[{ to: "test-vectors", title: "Test vector results", line: "What two independent verifiers returned" }]} />
      </>
    ),
  },

  /* ------------------------------------------------------------------ Testing and results */
  {
    slug: "test-vectors",
    title: "Test vectors",
    group: "Testing and results",
    description: "Eleven cases, two independent verifiers in two languages, full agreement.",
    source: "Chapter 7, section 7.1; Appendix B",
    body: () => (
      <>
        <Lead>
          Two verifiers written separately, in Python and Node.js, agree on every case: evidence that the specification
          is precise enough to implement without the project's code.
        </Lead>
        <Table
          head={["ID", "Case", "Expected", "Python", "Node.js"]}
          rows={[
            ["E1", "Valid static code", "ACCEPT", "pass", "pass"],
            ["E2", "Valid dynamic code, UGX 15,000", "ACCEPT", "pass", "pass"],
            ["N1", "Amount changed to 50,000, CRC recomputed", "REJECT_SIGNATURE", "pass", "pass"],
            ["N2", "One CRC digit changed", "REJECT_CRC", "pass", "pass"],
            ["N3", "Signature template removed, CRC recomputed", "REJECT_UNSIGNED", "pass", "pass"],
            ["N4", "Signed by an attacker's key, same key ID", "REJECT_SIGNATURE", "pass", "pass"],
            ["N5", "Valid dynamic code, 1 s after expiry", "REJECT_EXPIRED", "pass", "pass"],
            ["N6", "Key ID not in the trusted set", "REJECT_UNKNOWN_KID", "pass", "pass"],
            ["N7", "Validly signed, negative amount", "REJECT_AMOUNT", "pass", "pass"],
            ["N8", "Validly signed dynamic code, no amount", "REJECT_FORMAT", "pass", "pass"],
            ["N9", "Validly signed, zero amount", "REJECT_AMOUNT", "pass", "pass"],
          ]}
        />
        <Callout tone="info">
          N7–N9 are signed with the genuine key, so only the amount and format rules catch them. They guard against a
          provider bug that issues a bad code.
        </Callout>
      </>
    ),
  },
  {
    slug: "attack-tests",
    title: "Attack tests",
    group: "Testing and results",
    description: "One end-to-end test per adversary. Ten of twelve are automated and passing.",
    source: "Chapter 7, section 7.2",
    body: () => (
      <>
        <Lead>
          T1–T7 and T10–T12 are automated integration tests on real PostgreSQL and Redis, with a MarzPay test double that
          follows the published API. T8 and T9 need a phone and a deployed TLS server.
        </Lead>
        <Table
          head={["Test", "Procedure", "Expected", "Result"]}
          rows={[
            ["T1 (A1)", "Plain EMVCo code for the attacker's number over a till code", "Refused: unsigned", "Pass"],
            ["T2 (A1)", "Code with a fake template 81", "Refused: bad signature", "Pass"],
            ["T3 (A2)", "Second merchant's valid code scanned at the first merchant's till", "Other name and photo; distance warning; merchant 1 gets no alert", "Pass"],
            ["T4 (A3)", "Amount and merchant ID changed, CRC recomputed", "Refused: bad signature", "Pass"],
            ["T5 (A4)", "Pay a dynamic code, then scan a photo of it", "Second payment refused: replay", "Pass"],
            ["T6 (A4)", "Same dynamic code from two phones at once", "Exactly one payment", "Pass"],
            ["T7 (A5)", "Code containing a URL", "Wallet doesn't open it", "Pass"],
            ["T8 (A6)", "Intercept app traffic with a self-signed proxy", "Connection refused (pinning)", "Not run yet"],
            ["T9 (A6)", "Connect with SSLv3, TLS 1.0, TLS 1.1", "Handshake fails", "Not run yet"],
            ["T10 (A8)", "Retry with the same idempotency key", "One payment only", "Pass"],
            ["T11 (A6′)", "Fake collection.completed webhook, wrong or no signature", "Rejected; no credit", "Pass"],
            ["T12 (A6′)", "Same valid webhook delivered twice", "One ledger posting", "Pass"],
          ]}
        />
        <H2>Details that matter</H2>
        <ul>
          <li>T6: four concurrent requests for one dynamic code produced exactly one payment and one MarzPay call.</li>
          <li>T11: a wrong secret, a stale timestamp, a missing signature and an edited body were all refused with HTTP 401 and no ledger change. A correctly signed webhook was still not credited while the status query said “processing”.</li>
          <li>T12: three deliveries of one event produced one journal entry.</li>
        </ul>
        <Callout tone="ok" title="A real defect, found and fixed">
          When a stolen refresh token was reused, the session revocation was rolled back together with the failed
          request. It was fixed, and the test now passes.
        </Callout>
      </>
    ),
  },
  {
    slug: "performance",
    title: "Performance",
    group: "Testing and results",
    description: "How long one offline verification takes, and how big a code is.",
    source: "Chapter 7, section 7.3",
    body: () => (
      <>
        <Lead>Signature checking will not limit throughput. The database and the payment API will.</Lead>
        <p>
          One complete offline verification (parsing, CRC, Ed25519 check and field rules) on vector E2, averaged over
          20,000 runs on one core of an Intel Xeon at 2.3 GHz:
        </p>
        <Table
          head={["Implementation", "Platform", "Mean time"]}
          rows={[
            ["Python 3.13, cryptography", "Xeon 2.3 GHz, 1 core", "0.28 ms"],
            ["Node.js 22, built-in crypto", "Xeon 2.3 GHz, 1 core", "0.11 ms"],
            ["React Native wallet", "Low-end Android phone", "Not measured yet"],
          ]}
        />
        <p>At 0.11 ms per code, one server core can verify roughly 9,000 codes per second.</p>
        <H2>Code size</H2>
        <p>
          282 characters (static) and 306 (dynamic): both QR version 12 at error-correction level M, which prints legibly
          at about 3 cm.
        </p>
      </>
    ),
  },
  {
    slug: "prototype-audit",
    title: "Lessons from 2022",
    group: "Testing and results",
    description: "Ten findings in the team's own first prototype, and the design rule each one produced.",
    source: "Chapter 6, sections 6.3–6.4; Appendix C",
    body: () => (
      <>
        <Lead>
          The team audited its own 2022 prototype and reports the findings openly, because they show why each rule in the
          protocol exists.
        </Lead>
        <Table
          head={["2022 prototype", "Revised design"]}
          rows={[
            ["RSA encryption of the amount with the merchant's public key", "Ed25519 signature by the provider over the whole EMVCo payload"],
            ["Merchant ID outside the protected data", "Every field before ID 81 is signed"],
            ["Amount parsed with Number(); negatives accepted", "Amount must match ^[1-9][0-9]{0,12}$, offline and online"],
            ["Unauthenticated /deposit credited any amount", "Balances change only through confirmed collections and the ledger"],
            ["Payer and payee saved in two separate writes", "One database transaction with an idempotency key"],
            ["No replay protection", "Single-use nonce for dynamic codes, consumed atomically"],
            ["Secrets in the public repository; a short fixed JWT key", "Secrets in a secret manager; keys rotated; strong random JWT key"],
            ["Per-user RSA private keys in the database", "Provider keys only, inside an HSM or KMS"],
            ["“SSLv3” for traffic", "TLS 1.3, or TLS 1.2 with AEAD suites"],
          ]}
        />
        <Callout tone="warn" title="Encryption is not authentication">
          The 2022 code was the amount encrypted with the merchant's public key. Anyone who knew that key, and it was
          returned in the user JSON, could make a valid code. That is the core lesson SMQR is built on.
        </Callout>
      </>
    ),
  },
  {
    slug: "limitations",
    title: "Limitations and next steps",
    group: "Testing and results",
    description: "What SMQR doesn't solve yet, and the path from prototype to deployment.",
    source: "Chapter 8",
    body: () => (
      <>
        <Lead>Honest limits, then a staged path to a real deployment.</Lead>
        <H2>Limitations</H2>
        <ul>
          <li><strong>Coverage depends on wallets.</strong> A wallet that doesn't verify signatures gains no protection.</li>
          <li><strong>Look-alike merchants are mitigated, not prevented.</strong> The defence relies on customers reading the confirm screen and merchants acting on missing alerts.</li>
          <li><strong>Location is approximate.</strong> GPS is weak indoors and a geohash cell is about 150 m, so warnings need tuning.</li>
          <li><strong>Field verification is a trust point.</strong> A dishonest agent can register a fraudster.</li>
          <li><strong>No formal proof.</strong> The security argument is informal; a Tamarin or ProVerif model would strengthen it.</li>
          <li><strong>Prototype scale.</strong> Payments were tested against a MarzPay test double, and the app has not yet been tested on devices or with users.</li>
        </ul>
        <H2>Path to deployment</H2>
        <Steps
          items={[
            ["Harden", "Fix the prototype following the audit, and rotate every exposed credential."],
            ["Review", "An independent security review against OWASP MASVS."],
            ["Go live on MarzPay", "Move from sandbox to live keys with small transaction limits."],
            ["Direct operator APIs", "Add MTN MoMo and Airtel Money once live credentials are granted."],
            ["Partner and licence", "Pilot with a licensed provider or through the Bank of Uganda regulatory sandbox."],
            ["Pilot", "One market, smart and USSD merchants, measuring fraud reports, alert delivery and false warnings."],
            ["Operator integration", "Offer the verifier SDK and key set to MTN MoMo and Airtel Money."],
            ["Standardise", "Propose the 80/81 layout to the national switch."],
          ]}
        />
        <H2>Future work</H2>
        <ul>
          <li>Formal verification in Tamarin or ProVerif.</li>
          <li>A field study of how often customers read the confirm screen, and which wording works in English and Luganda.</li>
          <li>Multi-provider trust: a key directory so wallets trust codes from any licensed provider.</li>
        </ul>
      </>
    ),
  },
];
