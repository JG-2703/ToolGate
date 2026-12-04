import {
  DocPage, Section, P, H3, C, List, Callout, Example, Table, Tabs, Sequence, StateChain,
} from "../components/FlowDoc";

const SECTIONS = [
  ["overview", "Big picture"],
  ["ids", "Identifiers"],
  ["card-example", "Example: card purchase"],
  ["rails", "Card vs UPI"],
  ["types", "Transaction types"],
  ["refunds", "Refunds (full, parts, later)"],
  ["declines", "Declines"],
  ["simulator", "Simulator scenarios"],
  ["timing", "Timing"],
  ["trouble", "Troubleshooting"],
];

// ── example payloads (trimmed to the fields that matter; "…" = omitted) ────────
const CARD_AUTH = {
  transactionUniqueId: 1796363457490000,
  cardDetail: { referenceNumber: "6204430025899918", maskedCardNumber: "608363******1867", "…": "…" },
  transactionDetail: {
    transactionType: 2,
    transactionAmount: 5000,
    rrn: "326536684213",
    "…": "…",
  },
  merchantDetail: { merchantName: "DMART", city: "MUMBAI", mcc: "5411", "…": "…" },
};

const CARD_SETTLE = {
  transactionUniqueId: 1796363457490000,
  notificationUniqueId: 1796363457542000,
  cardDetail: { referenceNumber: "6204430025899918", "…": "…" },
  transactionDetail: {
    transactionType: 2,
    transactionAmount: 500000,
    rrn: "326536684213",
    approvalCode: "4821937650",
    message: "Transaction successful.",
    reasonCode: 0,
    transactionUniqueId: 1796363457542000,
    "…": "…",
  },
};

const UPI_AUTH = {
  transactionUniqueId: 1796363500120000,
  cardDetail: { referenceNumber: null, cardNumber: "6204430026865829", "…": "…" },
  transactionDetail: { transactionType: 2, transactionAmount: 250, rrn: null, "…": "…" },
  merchantDetail: { merchantName: "SWIGGY", payeeVPA: "swiggy@upi", mcc: "5812", "…": "…" },
};

const UPI_SETTLE = {
  transactionUniqueId: 1796363500120000,
  notificationUniqueId: 1796363500180000,
  cardDetail: { referenceNumber: null, cardNumber: "6204430026865829", "…": "…" },
  transactionDetail: {
    transactionType: 2,
    transactionAmount: 250,
    approvalCode: "7305518294",
    upiTxnType: "P2M",
    "…": "…",
  },
};

export default function PineLabsFlowPage() {
  return (
    <DocPage
      title="PineLabs — how the transaction flow works"
      subtitle="PineLabs sends Volopay two kinds of webhooks for every card or UPI spend. This page explains what each one does, how they connect, and what the simulator sends so you can read its results with confidence."
      sections={SECTIONS}
    >
      {/* ───────────────────────── 1 ───────────────────────── */}
      <Section id="overview" n={1} title="The big picture">
        <P>
          A PineLabs spend is a <strong>two-step conversation</strong>. First PineLabs asks Volopay
          "may this spend go through?" (the <strong>authorization</strong>), and later tells Volopay
          "the money actually moved" (the <strong>notification</strong>). Volopay keeps one expense
          across both and moves it through states as each message arrives.
        </P>
        <Table
          head={["Webhook", "Route", "What it does in Volopay"]}
          mono={[1]}
          rows={[
            ["Authorization", "POST …/callbacks/pinelabs-authorize", "Checks limits and balance, answers approved or declined, locks the funds (SpendAuth) and creates the expense as unsettled."],
            ["Transaction notification", "POST …/callbacks/pinelabs-txn-notifications", "The follow-up. Depending on transactionType it settles the expense, releases it (void / reversal) or creates a refund."],
          ]}
        />
        <StateChain
          states={[
            { name: "authorized", kind: "info" },
            { name: "unsettled", kind: "warn", via: "auth" },
            { name: "settled", kind: "ok", via: "debit notification" },
          ]}
        />
        <Sequence
          actors={["ToolGate (as PineLabs)", "Volopay API", "Volopay background jobs"]}
          steps={[
            { from: "ToolGate (as PineLabs)", to: "Volopay API", label: "POST pinelabs-authorize", note: "transactionUniqueId · rrn · amount", kind: "info" },
            { from: "Volopay API", to: "ToolGate (as PineLabs)", label: "authorizationStatus: 0", note: "0 = approved · 1 = declined", kind: "ok", dashed: true },
            { from: "Volopay API", to: "Volopay background jobs", label: "enqueue expense job", kind: "info", dashed: true },
            { from: "Volopay background jobs", to: "Volopay background jobs", label: "Expense created · unsettled", note: "SpendAuth locks the funds", kind: "warn" },
            { from: "ToolGate (as PineLabs)", to: "Volopay API", label: "POST pinelabs-txn-notifications", note: "type 2 · same rrn · new notificationUniqueId", kind: "info" },
            { from: "Volopay API", to: "Volopay background jobs", label: "enqueue (≈60 s delay)", kind: "info", dashed: true },
            { from: "Volopay background jobs", to: "Volopay background jobs", label: "Expense settled", note: "SettlementRecord → settle", kind: "ok" },
          ]}
        />
        <Callout kind="info" title="HTTP 200 does not mean settled">
          Both webhooks are accepted quickly and the real work runs in background jobs. A green
          result in ToolGate means <em>Volopay accepted the callback</em>. Always confirm the
          expense's final status in Volopay.
        </Callout>
      </Section>

      {/* ───────────────────────── 2 ───────────────────────── */}
      <Section id="ids" n={2} title="Identifiers that tie it together">
        <P>
          Three ids matter. Mixing them up is the most common reason a settle silently does nothing.
        </P>
        <Table
          head={["Field", "Where", "Rule"]}
          mono={[0]}
          rows={[
            ["rrn", "Card only — transactionDetail", "The card link key. Identical in the auth and every later notification for the same expense."],
            ["transactionUniqueId", "Top level (and inside transactionDetail)", "UPI link key. Same across auth + notifications for one expense; a new value for each new expense."],
            ["notificationUniqueId", "Notifications only", "Unique per webhook. Volopay remembers it forever — a repeat is ignored with “webhook already present”. Mint a fresh one for every notification, including every refund part."],
          ]}
        />
        <Callout kind="warn" title="Format limits">
          Real PineLabs ids are around 10 digits, and any id must fit a signed 64-bit integer (max
          19 digits). Longer ids overflow, collide, and then trigger “already present”. ToolGate
          generates time-based, always-increasing ids (about 16 digits) that stay within that limit
          and can never repeat.
        </Callout>
      </Section>

      {/* ───────────────────────── 3 ───────────────────────── */}
      <Section id="card-example" n={3} title="Example: a ₹5,000 card purchase at DMART">
        <P>
          Walk through the simplest end-to-end case. ToolGate fires the same two payloads PineLabs
          would. The fields shown are the ones Volopay actually reads; <C>…</C> hides the rest.
        </P>
        <H3>Step 1 — Authorization</H3>
        <Example data={CARD_AUTH} note="The card amount in the auth is in rupees (5000). rrn is the link key; referenceNumber identifies which Volopay card this is." />
        <P>
          Volopay checks the card, budget and limits. If everything passes it replies with{" "}
          <C>authorizationStatus: 0</C>, locks ₹5,000 and creates the expense as{" "}
          <strong>unsettled</strong>.
        </P>
        <H3>Step 2 — Settlement notification</H3>
        <Example data={CARD_SETTLE} note="Same rrn as the auth. Card amounts in notifications are in PAISE: ₹5,000 → 500000. notificationUniqueId is brand new." />
        <P>
          <C>transactionType: 2</C> means a debit. Volopay finds the expense through the{" "}
          <C>rrn</C>, records the settlement and flips the expense to <strong>settled</strong>.
        </P>
        <Callout kind="warn" title="Paise vs rupees">
          Volopay divides a <em>card</em> notification amount by 100 but reads a <em>UPI</em>{" "}
          notification amount as-is. ToolGate already applies the ×100 for cards; if you hand-build
          a card payload, remember it.
        </Callout>
      </Section>

      {/* ───────────────────────── 4 ───────────────────────── */}
      <Section id="rails" n={4} title="Card vs UPI">
        <P>
          Volopay decides which rail a webhook belongs to from one field:{" "}
          <C>cardDetail.referenceNumber</C>. Present means <strong>card</strong>, empty (null) means{" "}
          <strong>UPI</strong>.
        </P>
        <Table
          head={["", "Card", "UPI"]}
          rows={[
            ["Rail marker", "referenceNumber is set", "referenceNumber is null"],
            ["How Volopay finds the card", "referenceNumber", "cardDetail.cardNumber (the UPI account)"],
            ["Link key between messages", "transactionDetail.rrn", "top-level transactionUniqueId"],
            ["Notification amount unit", "paise (×100)", "rupees as-is"],
            ["Debit settles when…", "always", "only if approvalCode is present — otherwise the expense is reversed instead"],
            ["Refund type", "17", "23"],
          ]}
        />
        <Tabs tabs={["Card", "UPI"]}>
          {(i) =>
            i === 0 ? (
              <Callout kind="info" title="Card in one line">
                Keep <C>referenceNumber</C> populated in <em>both</em> the auth and every
                notification, link by <C>rrn</C>, send notification amounts in paise.
              </Callout>
            ) : (
              <>
                <Callout kind="info" title="UPI example — ₹250 to swiggy@upi (P2M)">
                  Set <C>referenceNumber</C> to null, put the account in <C>cardNumber</C>, link by
                  top-level <C>transactionUniqueId</C>, and always include <C>approvalCode</C> on the
                  settle.
                </Callout>
                <Example title="UPI authorization" data={UPI_AUTH} />
                <Example title="UPI settlement" data={UPI_SETTLE} note="Without approvalCode this debit would auto-reverse the expense instead of settling it." />
                <Callout kind="warn" title="Personal vs merchant">
                  MCC <C>0000</C> marks a personal P2P payment, which Volopay is expected to block.
                  Use a real merchant MCC (e.g. 5812) with <C>upiTxnType: P2M</C> for an allowed
                  payment.
                </Callout>
              </>
            )
          }
        </Tabs>
      </Section>

      {/* ───────────────────────── 5 ───────────────────────── */}
      <Section id="types" n={5} title="What each transactionType does">
        <P>
          After the auth, every notification carries <C>transactionDetail.transactionType</C>, which
          picks the action.
        </P>
        <Table
          head={["Code", "Name", "Volopay action", "Result"]}
          mono={[0]}
          rows={[
            ["2", "debit", "clear the expense", "unsettled → settled"],
            ["34", "cash withdrawal", "clear the expense", "settled (ATM)"],
            ["9", "void", "reverse the expense", "unsettled → released"],
            ["18", "reversal", "reverse the expense", "unsettled → released"],
            ["17", "refund (card)", "refund", "new negative expense"],
            ["21", "surcharge reversal", "refund", "new negative expense"],
            ["23", "UPI refund", "refund (UPI only)", "new negative expense"],
          ]}
        />
        <Callout kind="info" title="Refunds never edit the original">
          A refund or reversal of an already-settled expense creates a <strong>new negative
          expense</strong> linked to the original. The original stays settled.
        </Callout>
      </Section>

      {/* ───────────────────────── 6 ───────────────────────── */}
      <Section id="refunds" n={6} title="Refunds — full, in parts, and later">
        <P>
          A refund is a notification of type <C>17</C> (card) or <C>23</C> (UPI) that points at an
          expense by its link key. It can arrive right after settlement, days later, and in several
          pieces. The simulator supports all of these.
        </P>

        <H3>A. One full refund</H3>
        <P>
          Scenario <strong>Refund an expense</strong>, parts left blank. Sends auth → settle → one
          refund for the full amount.
        </P>

        <H3>B. Refund in parts, in one run</H3>
        <P>
          Fill <strong>Refund parts</strong> with, say, <C>1000, 1500, 2500</C> for a ₹5,000
          expense. ToolGate sends one refund notification per part, a few seconds apart:
        </P>
        <Table
          head={["Part", "transactionType", "Amount sent (card)", "rrn (link key)", "notificationUniqueId"]}
          mono={[1, 2, 3, 4]}
          rows={[
            ["1 of 3 · ₹1,000", "17", "100000 paise", "326536684213", "fresh (N1)"],
            ["2 of 3 · ₹1,500", "17", "150000 paise", "326536684213", "fresh (N2)"],
            ["3 of 3 · ₹2,500", "17", "250000 paise", "326536684213", "fresh (N3)"],
          ]}
        />
        <P>
          Link key identical, <C>notificationUniqueId</C> different every time. Reusing a
          notification id would make Volopay ignore that part.
        </P>

        <H3>C. Refund later, against an existing expense</H3>
        <P>
          Pick <strong>Refund existing expense</strong> and give it the expense's{" "}
          <strong>rrn</strong> (card) or <strong>transactionUniqueId</strong> (UPI), the original
          amount, and the refund amount. Only refund notifications are sent — no auth, no settle.
          Repeat for each further part. After a settle run, the simulator also keeps the expense in
          a <em>Refund this expense later</em> panel showing <em>original / refunded / remaining</em>{" "}
          so you can send the next part any time (it survives a page reload).
        </P>
        <Example
          title="Example — refund ₹1,000 later on a card expense"
          data={{
            transactionUniqueId: 1796363457490000,
            notificationUniqueId: 1796363990000000,
            cardDetail: { referenceNumber: "6204430025899918", "…": "…" },
            transactionDetail: {
              transactionType: 17,
              transactionAmount: 100000,
              rrn: "326536684213",
              message: "Transaction is already cancelled.",
              "…": "…",
            },
          }}
          note="Everything that identifies the expense (rrn, referenceNumber) matches the original; only the type, amount and notificationUniqueId differ."
        />

        <Callout kind="warn" title="Known Volopay behaviour — one refund per expense (checked Nov 2026)">
          <p style={{ margin: "0 0 6px" }}>
            In the Volopay staging code, once an expense has one refund (a <C>purchase_reversal</C>{" "}
            child), a later refund for the same expense is rejected with{" "}
            <C>parent expense have more than 1 reversal</C>. It is recorded only in the webhook's
            meta data (<C>refund_failed_by</C>) and the caller still gets a success response.
          </p>
          <List
            items={[
              <>Parts sent a few seconds apart in one run all get through, because the first refund's child expense doesn't exist yet — that is timing, not real partial-refund support.</>,
              <>A refund sent minutes or days later will be dropped.</>,
              <>No check was found that total refunds stay within the original amount.</>,
            ]}
          />
          <p style={{ margin: "6px 0 0" }}>
            ToolGate sends these correctly; whether Volopay accepts them is a backend question. To
            verify a late refund, look at the latest PineLabs webhook's <C>meta_data['refund_failed_by']</C>.
          </p>
        </Callout>
        <Callout kind="info" title="Over-refunds are warned, not blocked">
          If the total refunded exceeds the original amount, ToolGate still sends it and shows a
          warning, so you can test how Volopay reacts.
        </Callout>
      </Section>

      {/* ───────────────────────── 7 ───────────────────────── */}
      <Section id="declines" n={7} title="Declines">
        <P>
          A decline is <strong>Volopay's answer to the authorization</strong> — a response of{" "}
          <C>authorizationStatus: 1</C> plus a <C>responseMessage</C> — not a flag in the payload you
          send. That means the simulator cannot force one; the card or amount has to be set up to be
          refused.
        </P>
        <Table
          head={["Reason", "How to trigger it"]}
          rows={[
            ["Card not found", "Use a reference number that isn't mapped to a Volopay card."],
            ["Low card balance", "Card budget funded below the amount."],
            ["Low account balance", "Funded payments account below the amount."],
            ["Transaction limit breach", "Amount above the per-transaction limit (₹2,00,000 general; ATM ₹2,000; contactless ₹5,000)."],
            ["UPI limits", "UPI amount over ₹10,000, an amount over the ₹5,000 UPI activation limit, or more than 10 UPI transactions in a day."],
          ]}
        />
        <P>
          When the auth is declined no expense exists, so ToolGate stops the run — there is nothing
          to settle or refund. For the <em>Decline</em> scenario, success means the auth was
          genuinely refused.
        </P>
      </Section>

      {/* ───────────────────────── 8 ───────────────────────── */}
      <Section id="simulator" n={8} title="What each simulator scenario sends">
        <Table
          head={["Scenario", "Calls fired, in order", "Leaves the expense…"]}
          rows={[
            ["Create expense", "auth", "unsettled (funds locked)"],
            ["Create + settle", "auth → settle", "settled"],
            ["Decline an expense", "auth (expected to be refused)", "no expense"],
            ["Refund an expense", "auth → settle → refund ×N", "settled, plus N negative expenses"],
            ["Refund existing expense", "refund ×N only", "settled original, plus N more negative expenses"],
          ]}
        />
        <Callout kind="info" title="Client vs admin">
          Clients never see or choose the callback URLs — they come from server configuration. Admins
          can override them, but only to allow-listed hosts.
        </Callout>
      </Section>

      {/* ───────────────────────── 9 ───────────────────────── */}
      <Section id="timing" n={9} title="Timing — why there are waits">
        <List
          items={[
            <>The auth creates the expense in a <strong>background job</strong>. A settle that arrives before it finishes finds nothing and does nothing. ToolGate waits about 3 seconds between steps (configurable).</>,
            <>On the v1 callback route Volopay delays processing of notifications: roughly <strong>1 minute</strong> for a debit and <strong>2 minutes</strong> for refunds, reversals and voids. A refund's negative expense appears roughly 30 seconds after that. (The v3 route processes straight away.)</>,
            <>So after a run, give Volopay a few minutes before judging the final state.</>,
          ]}
        />
      </Section>

      {/* ───────────────────────── 10 ───────────────────────── */}
      <Section id="trouble" n={10} title="Troubleshooting">
        <Table
          head={["Symptom", "Likely cause", "What to do"]}
          rows={[
            ["“webhook already present”", "A notificationUniqueId (or the id Volopay dedups on) was reused.", "Run a fresh simulation — ToolGate mints new ids each time. Don't replay an old payload."],
            ["Settle returned 200 but expense stays unsettled", "Settle reached Volopay before the expense existed, or the processing delay hasn't elapsed.", "Wait a few minutes. If still unsettled, check the rrn / transactionUniqueId matches the auth."],
            ["UPI expense got reversed instead of settled", "UPI debit sent without approvalCode.", "ToolGate adds it automatically; if you built the payload by hand, include approvalCode."],
            ["“client mapping not found” / “provider card id not found”", "The card reference isn't mapped to a Volopay card in that environment.", "Use a card reference that exists in the target environment."],
            ["Card settle amount looks 100× off", "Card notification sent in rupees instead of paise.", "Card notifications are in paise; UPI in rupees."],
            ["A later refund shows success but nothing happens", "Volopay rejects a second refund for the same expense (see Refunds section).", "Check meta_data['refund_failed_by'] on the webhook."],
            ["401 Unauthorized", "Production only: PineLabs callbacks are IP-allowlisted there. Staging and dev skip the check.", "Use a staging target, or have your IP allow-listed."],
          ]}
        />
      </Section>
    </DocPage>
  );
}
