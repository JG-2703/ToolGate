import {
  DocPage, Section, P, H3, C, List, Callout, Example, Table, Tabs, Sequence, StateChain,
} from "../components/FlowDoc";

const SECTIONS = [
  ["overview", "Big picture"],
  ["ids", "Identifiers & signs"],
  ["single", "Example: one purchase"],
  ["declines", "Declines"],
  ["multi-auth", "Auth in parts → one clearing"],
  ["refunds", "Partial refunds"],
  ["reversal", "Reversal"],
  ["timing", "Timing"],
  ["panels", "ToolGate panels"],
  ["trouble", "Troubleshooting"],
];

const ACTOR_TG = "ToolGate (as Airwallex)";
const ACTOR_API = "Volopay API";
const ACTOR_JOB = "Volopay background jobs";

// ── example payloads (trimmed to the fields Volopay reads; "…" = omitted) ──────
const MERCHANT = { name: "SHERWIN-WILLIAMS", city: "Franklin", country: "USA", category_code: "8661" };

const AUTH = {
  card_id: "1e695d28-467f-4d9a-bd1f-59187abcb98b",
  transaction_id: "tx-auth-1",
  lifecycle_id: "lc-7f3a",
  transaction_type: "AUTHORIZATION",
  transaction_amount: 100,
  transaction_currency: "USD",
  merchant: MERCHANT,
  "…": "…",
};

const AUTH_RESPONSE = {
  transaction_id: "tx-auth-1",
  response_status: "AUTHORIZED",
  status_reason: "valid transaction",
};

const SUCCESS = {
  name: "issuing.transaction.succeeded",
  data: {
    card_id: "1e695d28-…",
    lifecycle_id: "lc-7f3a",
    transaction_id: "tx-auth-1",
    transaction_type: "AUTHORIZATION",
    status: "PENDING",
    transaction_amount: -100,
    billing_amount: -100,
    billing_currency: "USD",
    remote_auth: { response_status: "AUTHORIZED" },
    "…": "…",
  },
};

const CLEARING = {
  name: "issuing.transaction.succeeded",
  data: {
    card_id: "1e695d28-…",
    lifecycle_id: "lc-7f3a",
    transaction_id: "tx-clearing-1",
    transaction_type: "CLEARING",
    status: "APPROVED",
    transaction_amount: -100,
    billing_amount: -100,
    billing_currency: "USD",
    matched_authorizations: ["tx-auth-1"],
    "…": "…",
  },
};

const MULTI_CLEARING = {
  name: "issuing.transaction.succeeded",
  data: {
    lifecycle_id: "lc-7f3a",
    transaction_id: "tx-clearing-1",
    transaction_type: "CLEARING",
    status: "APPROVED",
    transaction_amount: -175,
    billing_amount: -175,
    billing_currency: "USD",
    matched_authorizations: ["tx-auth-1", "tx-auth-2", "tx-auth-3"],
    "…": "…",
  },
};

const REFUND = {
  name: "issuing.transaction.succeeded",
  data: {
    lifecycle_id: "lc-7f3a",
    transaction_id: "tx-refund-1",
    transaction_type: "REFUND",
    status: "APPROVED",
    transaction_amount: 60,
    billing_amount: 60,
    billing_currency: "USD",
    matched_authorizations: ["tx-auth-1", "tx-auth-2", "tx-auth-3"],
    "…": "…",
  },
};

export default function AirwallexFlowPage() {
  return (
    <DocPage
      title="Airwallex — how the transaction flow works"
      subtitle="Airwallex drives a card purchase through several webhooks that all land on one Volopay endpoint. This page explains each stage, how a purchase authorized in parts is cleared once, and how partial refunds work."
      sections={SECTIONS}
    >
      {/* ───────────────────────── 1 ───────────────────────── */}
      <Section id="overview" n={1} title="The big picture">
        <P>
          Every message goes to the same route —{" "}
          <C>POST /api/v3/airwallex/v1/txn_notification</C>. Volopay tells them apart by whether the
          body has a <C>name</C> and by <C>transaction_type</C>.
        </P>
        <Table
          head={["Stage", "What Airwallex sends", "What Volopay does"]}
          rows={[
            ["1 · Authorization", "No name. transaction_type: AUTHORIZATION. A synchronous question: “approve this?”", "Runs the checks (card, budget, MCC, limits, balance), answers AUTHORIZED or DECLINED in the response, and locks the funds (a SpendAuth)."],
            ["2 · Auth result", "issuing.transaction.succeeded / .failed · type AUTHORIZATION", "Succeeded → creates the expense (unsettled). Failed → creates a declined expense."],
            ["3 · Clearing", "issuing.transaction.succeeded · type CLEARING", "Records a settlement against the expense; the expense becomes settled."],
            ["4 · Refund", "issuing.transaction.succeeded · type REFUND (positive amount)", "Records a negative settlement → a refund expense on the settled one."],
            ["Reversal", "issuing.transaction.succeeded · type REVERSAL", "Voids an auth that has not cleared yet → expense released."],
          ]}
        />
        <StateChain
          states={[
            { name: "authorized", kind: "info" },
            { name: "unsettled", kind: "warn", via: "stage 2" },
            { name: "settled", kind: "ok", via: "clearing" },
            { name: "refunded (child)", kind: "danger", via: "refund" },
          ]}
        />
        <Sequence
          actors={[ACTOR_TG, ACTOR_API, ACTOR_JOB]}
          steps={[
            { from: ACTOR_TG, to: ACTOR_API, label: "1 · Authorization", note: "transaction_type: AUTHORIZATION", kind: "info" },
            { from: ACTOR_API, to: ACTOR_TG, label: "response_status: AUTHORIZED", note: "or DECLINED + status_reason", kind: "ok", dashed: true },
            { from: ACTOR_API, to: ACTOR_API, label: "SpendAuth created", note: "funds locked", kind: "warn" },
            { from: ACTOR_TG, to: ACTOR_API, label: "2 · issuing.transaction.succeeded", note: "type AUTHORIZATION", kind: "info" },
            { from: ACTOR_API, to: ACTOR_JOB, label: "enqueue expense job", note: "random delay, up to ~5 min", kind: "info", dashed: true },
            { from: ACTOR_JOB, to: ACTOR_JOB, label: "Expense created · unsettled", note: "SpendAuth settled into it", kind: "warn" },
            { from: ACTOR_TG, to: ACTOR_API, label: "3 · CLEARING", note: "matched_authorizations → auth ids", kind: "info" },
            { from: ACTOR_API, to: ACTOR_API, label: "SettlementRecord created", note: "status: pending", kind: "info" },
            { from: ACTOR_JOB, to: ACTOR_JOB, label: "Daily settlement job → settled", note: "see Timing", kind: "ok" },
          ]}
        />
      </Section>

      {/* ───────────────────────── 2 ───────────────────────── */}
      <Section id="ids" n={2} title="Identifiers & signs">
        <Table
          head={["Field", "Meaning", "Notes"]}
          mono={[0]}
          rows={[
            ["card_id", "Which card.", "Must be mapped to a Volopay card; it also tells Volopay which client (tenant) to use."],
            ["lifecycle_id", "Groups all events of one card transaction.", "Volopay stores it as the expense's reference and uses it first to find the expense."],
            ["transaction_id", "Unique per event.", "Every authorization, clearing and refund has its own. Stage 2 repeats its auth's transaction_id."],
            ["matched_authorizations", "On clearing / refund / reversal: the auth transaction_id(s) it relates to.", "A list. A purchase authorized in parts lists every part. Used as a fallback lookup."],
            ["account_id", "The Airwallex account.", "Optional when card_id is present — card_id is looked up first."],
            ["billing_amount / transaction_amount", "Amount in the card's billing currency / the merchant's currency.", "Stage 2 and clearing send them negative (money leaving). Refund and reversal send them positive. Volopay takes the absolute value and applies the sign from the type."],
          ]}
        />
      </Section>

      {/* ───────────────────────── 3 ───────────────────────── */}
      <Section id="single" n={3} title="Example: one $100 purchase">
        <H3>Stage 1 — Authorization (synchronous)</H3>
        <Example title="Request" data={AUTH} />
        <Example title="Volopay's response" data={AUTH_RESPONSE} note="This response is the real approve/decline decision." />
        <H3>Stage 2 — Auth result</H3>
        <Example data={SUCCESS} note="Same transaction_id as the auth. Status is PENDING. Creates the unsettled expense (after a delay)." />
        <H3>Stage 3 — Clearing</H3>
        <Example data={CLEARING} note="A new transaction_id for the clearing itself; matched_authorizations points back at the auth. Status must be APPROVED." />
        <Callout kind="info" title="The clearing amount can differ from the auth">
          Tips, FX and partial captures make the final amount differ from what was authorized.
          Volopay adjusts the expense to the cleared amount. In ToolGate you can edit the clearing
          amount to test exactly that.
        </Callout>
      </Section>

      {/* ───────────────────────── 4 ───────────────────────── */}
      <Section id="declines" n={4} title="Declines">
        <P>
          The decision is made in the <strong>Stage 1 response</strong>. Volopay answers{" "}
          <C>DECLINED</C> with a <C>status_reason</C>; no funds are locked. Airwallex then sends{" "}
          <C>issuing.transaction.failed</C>, which creates a declined expense carrying that reason.
        </P>
        <Table
          head={["Reason", "Cause"]}
          mono={[0]}
          rows={[
            ["card_inactive", "Card is blocked or inactive."],
            ["no_card_budget", "No budget is selected for the card."],
            ["secondary_card_not_supported_currency", "Transaction currency isn't supported on a secondary card."],
            ["merchant_not_allowed / mcc_not_allowed", "Merchant or category blocked by policy."],
            ["ppi_limit_breach / transaction_amount_limit_breach", "Over the USD 100,000 PPI limit or the card's per-transaction limit."],
            ["low_card_balance / low_budget_balance / low_account_balance", "Not enough available balance on the card, budget or payments account."],
          ]}
        />
        <Callout kind="info" title="In ToolGate">
          In <strong>AUTO</strong> mode the result sent in Stage 2 is guessed from the Stage 1
          response, or you can force SUCCESS / DECLINED for each auth. The decline reason you pick is
          what goes in the failed event.
        </Callout>
      </Section>

      {/* ───────────────────────── 5 ───────────────────────── */}
      <Section id="multi-auth" n={5} title="Authorized in parts, cleared once">
        <P>
          Some purchases are authorized in several steps — a hotel raising a hold, a delivery split
          into shipments. The merchant then submits <strong>one clearing for the total</strong>.
        </P>
        <H3>Example — $100 + $50 + $25</H3>
        <Table
          head={["#", "Event", "transaction_id", "Amount"]}
          mono={[2]}
          rows={[
            ["1", "Authorization", "tx-auth-1", "100"],
            ["2", "Authorization", "tx-auth-2", "50"],
            ["3", "Authorization", "tx-auth-3", "25"],
            ["4", "ONE clearing", "tx-clearing-1", "175 (= 100 + 50 + 25)"],
          ]}
        />
        <Example
          title="The single clearing"
          data={MULTI_CLEARING}
          note="billing_amount is the sum, and matched_authorizations lists every auth transaction_id."
        />
        <P>
          In ToolGate use <strong>+ ADD AUTH</strong> for each part. Each auth gets its own{" "}
          <C>transaction_id</C> and its own result (succeeded or declined). The clearing defaults to
          the sum of the <em>successful</em> auths and lists only those ids — a declined part is left
          out.
        </P>
        <H3>Shared vs separate lifecycle</H3>
        <Tabs tabs={["Shared id", "Separate ids"]}>
          {(i) =>
            i === 0 ? (
              <Callout kind="info" title="Shared lifecycle_id (default)">
                All parts carry the same <C>lifecycle_id</C>, each with its own{" "}
                <C>transaction_id</C>. This is how an <em>incremental</em> authorization looks.
                Volopay can tie the parts together by <C>lifecycle_id</C>.
              </Callout>
            ) : (
              <Callout kind="info" title="Separate lifecycle_ids">
                Every part gets its own <C>lifecycle_id</C>, like independent holds from the same
                merchant. The only link between them is the clearing's{" "}
                <C>matched_authorizations</C> list.
              </Callout>
            )
          }
        </Tabs>
        <Callout kind="warn" title="How Volopay handles this — verify on staging (read from the code, Nov 2026)">
          <List
            items={[
              <>Each succeeded auth creates <strong>its own expense</strong>. With a shared lifecycle, parts 2 and 3 become child expenses of part 1.</>,
              <>A clearing settles <strong>one</strong> expense: the one whose amount equals the clearing, otherwise the oldest on that <C>lifecycle_id</C>. The <C>matched_authorizations</C> fallback compares against the expense reference, which for these expenses is the lifecycle id, so it rarely matches.</>,
              <>So a $175 clearing likely lands on the $100 expense (adjusting it to $175) and leaves the $50 and $25 expenses unsettled. Check all three expenses after a run.</>,
            ]}
          />
        </Callout>
      </Section>

      {/* ───────────────────────── 6 ───────────────────────── */}
      <Section id="refunds" n={6} title="Partial refunds">
        <P>
          After clearing, money can come back in any number of pieces. Each refund is its own{" "}
          <C>REFUND</C> notification with a <strong>positive</strong> amount and a fresh{" "}
          <C>transaction_id</C>.
        </P>
        <H3>Example — $175 cleared, refunded as $60 then $40</H3>
        <Table
          head={["Refund", "transaction_id", "Amount", "Refunded so far", "Remaining"]}
          mono={[1]}
          rows={[
            ["1", "tx-refund-1", "60", "60", "115"],
            ["2", "tx-refund-2", "40", "100", "75"],
            ["later…", "tx-refund-3", "up to 75", "…", "…"],
          ]}
        />
        <Example data={REFUND} note="Positive billing_amount = credit back. matched_authorizations carries the same auth ids as the clearing." />
        <P>
          In ToolGate's refund panel, leave the amount blank to refund whatever remains, or enter any
          amount. The panel shows <em>cleared / refunded / remaining</em>, and the whole session is
          kept in your browser so you can send the next refund later — even after a reload.
        </P>
        <Callout kind="info" title="What Volopay does with a refund">
          A refund creates a negative settlement linked to the expense. On a settled expense that
          becomes a new negative child expense, so partial refunds each show up separately. Like
          clearing, it is processed by the daily settlement job (see Timing).
        </Callout>
        <Callout kind="info" title="Over-refunds are warned, not blocked">
          Sending more than the remaining amount shows a warning but is still sent, so you can test
          how Volopay reacts.
        </Callout>
      </Section>

      {/* ───────────────────────── 7 ───────────────────────── */}
      <Section id="reversal" n={7} title="Reversal">
        <P>
          A reversal tells Volopay the authorization is cancelled before it ever cleared — the funds
          are released and the expense is voided. Volopay processes it about 5 minutes later.
        </P>
        <List
          items={[
            <>The parent expense must still be <strong>unsettled</strong>. After clearing it is rejected with <C>Parent expense is not unsettled</C>.</>,
            <>The reversal amount must equal the parent's transaction amount, and only one reversal is allowed per expense.</>,
            <>Failures are recorded on the webhook as <C>reversal_failed_by</C>; the caller still sees success.</>,
          ]}
        />
        <Callout kind="warn" title="ToolGate note">
          The Lifecycle panel currently enables <strong>Reversal only after clearing</strong>, but a
          real reversal belongs <em>before</em> clearing. To test a valid reversal, use the{" "}
          <strong>Notification Webhook</strong> tab with the auth's ids, before sending a clearing.
        </Callout>
      </Section>

      {/* ───────────────────────── 8 ───────────────────────── */}
      <Section id="timing" n={8} title="Timing — what to wait for">
        <List
          items={[
            <>The Stage 2 expense is created by a job with a <strong>random delay of up to about 5 minutes</strong>. Wait until the expense exists before sending clearing.</>,
            <>If a clearing arrives before the expense exists, Volopay treats it as a <em>direct clearing</em>: it files the settlement without a parent and later creates a separate expense for it — a duplicate.</>,
            <>Clearing and refund only create a pending settlement record. The <strong>daily settlement job</strong> moves it to settled, and it runs on the previous day's records, so a clearing sent today is normally settled by tomorrow's run. On staging someone may need to trigger that job to see the result sooner.</>,
            <>Reversals are processed about 5 minutes after they arrive.</>,
          ]}
        />
      </Section>

      {/* ───────────────────────── 9 ───────────────────────── */}
      <Section id="panels" n={9} title="Which ToolGate panel sends what">
        <Table
          head={["Where", "What it does"]}
          rows={[
            ["Lifecycle tab", "Walks one purchase end to end: one or more authorizations (+ ADD AUTH), the single summed clearing, repeatable partial refunds, and reversal. Remembers the transaction so you can come back to it."],
            ["Notification Webhook tab", "Sends any single message on its own — success, declined, clearing, refund, reversal — from ids you paste in. Several comma-separated transaction ids make a multi-auth clearing or refund. Use it to replay a dropped webhook or send a reversal before clearing."],
            ["Load Test tab", "Fires many independent transactions concurrently to measure latency and success rate. It is a performance tool — use the Lifecycle tab for multi-part auths and partial refunds."],
          ]}
        />
        <P>
          The target URL and headers are set once in the left panel. Volopay only accepts these calls
          from allow-listed IPs, so ToolGate's outbound IP must be on that list.
        </P>
      </Section>

      {/* ───────────────────────── 10 ───────────────────────── */}
      <Section id="trouble" n={10} title="Troubleshooting">
        <Table
          head={["Symptom", "Likely cause", "What to do"]}
          rows={[
            ["401 Unauthorized {“errors”:[“Unauthorized”]}", "ToolGate's outbound IP is not in Volopay's Airwallex IP allowlist (enforced on staging too). Headers are not the issue.", "Ask for the IP (e.g. the VPN exit IP) to be added to the environment's allowlist."],
            ["“No card or account found”", "card_id isn't mapped to a Volopay card in that environment.", "Use a card_id that exists there."],
            ["DECLINED with internal_error", "Missing card setup — no selected budget, or no funded payments account in the card's currency.", "Check the card's budget and the account for that currency."],
            ["A second expense appears after clearing", "Clearing was sent before the Stage 2 expense existed.", "Wait for the expense, then clear."],
            ["Clearing accepted but expense not settled", "Settlement is waiting for the daily settlement job.", "Wait for the job or have it triggered."],
            ["Reversal “succeeds” but nothing is voided", "Parent already settled, or amount differs (reversal_failed_by on the webhook).", "Reverse before clearing, with the parent's exact amount."],
            ["Multi-auth clearing settles only one expense", "Volopay settles a single expense per clearing (see section 5).", "Compare all auth expenses after the run and raise it with the backend owners if unexpected."],
          ]}
        />
      </Section>
    </DocPage>
  );
}
