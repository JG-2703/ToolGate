import { useState } from "react";

// ── scenario definitions (client-facing language) ──────────────────────────────
const SCENARIOS = [
  {
    id: "create",
    title: "Create expense",
    blurb: "Authorization only. Creates a pending (unsettled) expense.",
    steps: "auth",
  },
  {
    id: "settle",
    title: "Create + settle",
    blurb: "Authorization then settlement. Expense becomes settled.",
    steps: "auth → settle",
  },
  {
    id: "decline",
    title: "Decline an expense",
    blurb: "Authorization expected to be rejected. The card must be configured to decline (block policy / limit).",
    steps: "auth (expect decline)",
  },
  {
    id: "refund",
    title: "Refund an expense",
    blurb: "Settle an expense, then refund it - in one go, or in several partial parts.",
    steps: "auth → settle → refund (×N)",
  },
  {
    id: "refund_later",
    title: "Refund existing expense",
    blurb: "Send a refund (full or partial) against an expense settled earlier. Repeat for each part.",
    steps: "refund (×N)",
  },
];

// "1000, 1500" -> [1000, 1500]; blank -> []; anything invalid -> null.
function parseAmounts(text) {
  const t = (text || "").trim();
  if (!t) return [];
  const parts = t.split(/[,\s]+/).filter(Boolean).map(Number);
  return parts.every((n) => Number.isFinite(n) && n > 0) ? parts : null;
}
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const money = (n) => Number(n.toFixed(2)).toString();

const EXPENSE_KEY = "toolgate.pinelabs.lastExpense";
function loadExpense() {
  try { return JSON.parse(localStorage.getItem(EXPENSE_KEY) || "null"); } catch { return null; }
}
function saveExpense(e) {
  try {
    if (e) localStorage.setItem(EXPENSE_KEY, JSON.stringify(e));
    else localStorage.removeItem(EXPENSE_KEY);
  } catch { /* storage unavailable - tracking just won't survive a reload */ }
}

const MCC_PRESETS = [
  { code: "6011", label: "ATM / cash" },
  { code: "5411", label: "Grocery" },
  { code: "5812", label: "Restaurant" },
  { code: "4121", label: "Taxi / rideshare" },
  { code: "5045", label: "Electronics" },
  { code: "0000", label: "UPI personal (block)" },
];

function stepDot(ok) {
  const color = ok ? "var(--ok)" : "var(--danger)";
  return (
    <span
      style={{
        width: 8,
        height: 8,
        borderRadius: "50%",
        background: color,
        display: "inline-block",
      }}
    />
  );
}

function StepCard({ res }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="panel-2"
      style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}
        onClick={() => setOpen((o) => !o)}
      >
        {stepDot(res.ok)}
        <span
          style={{
            fontSize: 12,
            fontFamily: "JetBrains Mono, monospace",
            fontWeight: 700,
            color: "var(--text-primary)",
            flex: 1,
          }}
        >
          {res.label || res.step}
        </span>
        <span
          style={{
            fontSize: 11,
            fontFamily: "JetBrains Mono, monospace",
            color: res.ok ? "var(--ok)" : "var(--danger)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {res.status} · {res.latency_ms}ms {open ? "▾" : "▸"}
        </span>
      </div>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Collapsible title="RESPONSE" data={res.response} />
          <Collapsible title="PAYLOAD SENT" data={res.payload} />
        </div>
      )}
    </div>
  );
}

function Collapsible({ title, data }) {
  return (
    <div>
      <div className="label" style={{ marginBottom: 4 }}>{title}</div>
      <pre
        style={{
          margin: 0,
          background: "var(--bg-base)",
          border: "1px solid var(--border-subtle)",
          padding: "8px 10px",
          fontSize: 10.5,
          fontFamily: "JetBrains Mono, monospace",
          color: "var(--text-secondary)",
          overflowX: "auto",
          maxHeight: 220,
          overflowY: "auto",
        }}
      >
        {typeof data === "string" ? data : JSON.stringify(data, null, 2)}
      </pre>
    </div>
  );
}

export default function ExpenseSimulatorPage({ showEndpointFields = false }) {
  const [scenario, setScenario] = useState("settle");
  const [txnType, setTxnType] = useState("card");
  const [amount, setAmount] = useState(5000);
  const [cardRef, setCardRef] = useState("");
  const [payeeVpa, setPayeeVpa] = useState("");
  const [upiCardNumber, setUpiCardNumber] = useState("");
  const [mcc, setMcc] = useState("6011");
  const [merchant, setMerchant] = useState(""); // blank = random
  const [authUrl, setAuthUrl] = useState("");
  const [notifUrl, setNotifUrl] = useState("");

  // refund inputs
  const [refundParts, setRefundParts] = useState("");       // "refund": parts, blank = full
  const [linkRrn, setLinkRrn] = useState("");               // "refund_later" (card)
  const [linkTxnId, setLinkTxnId] = useState("");           // "refund_later" (UPI)
  const [alreadyRefunded, setAlreadyRefunded] = useState("");

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  // Last settled expense, kept so more partial refunds can be sent later
  // (survives reload via localStorage).
  const [expense, setExpense] = useState(loadExpense);
  const [followAmt, setFollowAmt] = useState("");
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState("");
  const [followResult, setFollowResult] = useState(null);

  const isUpi = txnType === "upi";
  const parts = parseAmounts(refundParts);
  const partsTotal = parts ? sum(parts) : 0;

  const post = async (body) => {
    const r = await fetch("/api/pinelabs/scenario", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      throw new Error(typeof e.detail === "string" ? e.detail : `Request failed (${r.status})`);
    }
    return r.json();
  };

  const remember = (e) => { setExpense(e); saveExpense(e); };

  const run = async () => {
    setError("");
    setResult(null);
    setFollowResult(null);
    setFollowError("");
    setBusy(true);
    try {
      const body = {
        scenario,
        txn_type: txnType,
        amount: Number(amount),
        mcc,
        merchant_name: merchant,
        card_ref: cardRef,
        payee_vpa: payeeVpa,
        upi_card_number: upiCardNumber,
        auth_url: authUrl,
        notification_url: notifUrl || null,
      };
      if (scenario === "refund" || scenario === "refund_later") {
        body.refund_amounts = parts || [];
      }
      if (scenario === "refund_later") {
        body.link_rrn = linkRrn.trim();
        body.link_txn_unique_id = linkTxnId.trim() ? linkTxnId.trim() : null;
        body.already_refunded = Number(alreadyRefunded) || 0;
      }
      const res = await post(body);
      setResult(res);
      // Track this expense so further partial refunds can be sent later.
      const settled = scenario === "refund_later"
        ? res.refunded > 0
        : res.steps?.some((st) => st.step === "settle" && st.ok);
      if (res.link && settled && (scenario === "settle" || scenario === "refund" || scenario === "refund_later")) {
        const base = scenario === "refund_later"
          ? { refunded: (Number(alreadyRefunded) || 0) + (res.refunded || 0) }
          : { refunded: res.refunded || 0 };
        remember({
          txnType,
          cardRef,
          payeeVpa,
          upiCardNumber,
          mcc,
          merchant,
          authUrl,
          notifUrl,
          link: res.link,
          original: res.original_amount,
          ...base,
        });
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Send ONE more partial refund against the tracked expense.
  const refundMore = async () => {
    const amt = Number(followAmt);
    if (!expense || !(amt > 0)) return;
    setFollowError("");
    setFollowResult(null);
    setFollowBusy(true);
    try {
      const res = await post({
        scenario: "refund_later",
        txn_type: expense.txnType,
        amount: expense.original,
        mcc: expense.mcc,
        merchant_name: expense.merchant,
        card_ref: expense.cardRef,
        payee_vpa: expense.payeeVpa,
        upi_card_number: expense.upiCardNumber || "",
        auth_url: expense.authUrl,
        notification_url: expense.notifUrl || null,
        refund_amounts: [amt],
        link_rrn: expense.link.rrn || "",
        link_txn_unique_id: expense.link.txn_unique_id,
        already_refunded: expense.refunded,
      });
      setFollowResult(res);
      if (res.refunded > 0) {
        remember({ ...expense, refunded: expense.refunded + res.refunded });
        setFollowAmt("");
      }
    } catch (e) {
      setFollowError(e.message);
    } finally {
      setFollowBusy(false);
    }
  };

  const active = SCENARIOS.find((s) => s.id === scenario);

  // In client mode (endpoint fields hidden) URLs come from server config, so we
  // don't require them here. In admin mode they must be entered.
  const needsAuthUrl = scenario !== "refund_later";
  const urlsOk = showEndpointFields
    ? (!needsAuthUrl || authUrl) &&
      (scenario === "create" || scenario === "decline" || notifUrl)
    : true;
  // refund_later identifies the expense by its link key instead of creating one.
  const linkOk = scenario !== "refund_later" || (isUpi ? !!linkTxnId.trim() : !!linkRrn.trim());
  const partsOk =
    parts !== null && (scenario !== "refund_later" || parts.length > 0);
  const canRun = urlsOk && linkOk && partsOk && (isUpi ? true : cardRef);

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "32px 24px 64px" }}>
      <h1
        style={{
          fontSize: 15,
          fontFamily: "JetBrains Mono, monospace",
          fontWeight: 700,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: "var(--text-primary)",
          textAlign: "center",
          marginBottom: 4,
        }}
      >
        Create an expense simulation
      </h1>
      <p
        style={{
          textAlign: "center",
          fontSize: 12,
          color: "var(--text-muted)",
          marginBottom: 24,
        }}
      >
        Pick a scenario, fill the details, and run. The exact PineLabs callbacks fire.
      </p>

      {/* scenario picker */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 10,
          marginBottom: 20,
        }}
      >
        {SCENARIOS.map((s) => {
          const on = s.id === scenario;
          return (
            <button
              key={s.id}
              onClick={() => { setScenario(s.id); setResult(null); }}
              style={{
                textAlign: "left",
                padding: "12px 14px",
                cursor: "pointer",
                background: on ? "var(--accent-glow)" : "var(--bg-surface)",
                border: `1px solid ${on ? "var(--accent)" : "var(--border-subtle)"}`,
                borderRadius: 4,
              }}
            >
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 700,
                  fontFamily: "JetBrains Mono, monospace",
                  color: on ? "var(--accent)" : "var(--text-primary)",
                  marginBottom: 4,
                }}
              >
                {s.title}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.4 }}>
                {s.blurb}
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: "var(--text-secondary)",
                  fontFamily: "JetBrains Mono, monospace",
                  marginTop: 6,
                }}
              >
                {s.steps}
              </div>
            </button>
          );
        })}
      </div>

      {/* inputs */}
      <div className="panel" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, marginBottom: 20 }}>
        {/* txn type */}
        <div style={{ display: "flex", gap: 8 }}>
          {["card", "upi"].map((t) => (
            <button
              key={t}
              onClick={() => setTxnType(t)}
              className="btn"
              style={{
                flex: 1,
                background: txnType === t ? "var(--accent)" : "transparent",
                color: txnType === t ? "#fff" : "var(--text-muted)",
                border: "1px solid var(--border-strong)",
              }}
            >
              {t.toUpperCase()}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Labeled label={scenario === "refund_later" ? "ORIGINAL AMOUNT (₹)" : "AMOUNT (₹)"}>
            <input className="input" type="number" value={amount}
              onChange={(e) => setAmount(e.target.value)} />
          </Labeled>
          <Labeled label="MCC">
            <select className="input" value={mcc} onChange={(e) => setMcc(e.target.value)}
              style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 12 }}>
              {MCC_PRESETS.map((m) => (
                <option key={m.code} value={m.code}>{m.code} — {m.label}</option>
              ))}
            </select>
          </Labeled>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {isUpi ? (
            <Labeled label="PAYEE VPA">
              <input className="input" value={payeeVpa} placeholder="name@upi"
                onChange={(e) => setPayeeVpa(e.target.value)} spellCheck={false} />
            </Labeled>
          ) : (
            <Labeled label="CARD REFERENCE">
              <input className="input" value={cardRef} placeholder="6204430025899918"
                onChange={(e) => setCardRef(e.target.value)} spellCheck={false} />
            </Labeled>
          )}
          <Labeled label="MERCHANT (blank = random)">
            <input className="input" value={merchant} placeholder="RAPIDO"
              onChange={(e) => setMerchant(e.target.value)} spellCheck={false} />
          </Labeled>
        </div>

        {isUpi && (
          <Labeled label="CARD NUMBER - Wallet ID (blank = default)">
            <input className="input" value={upiCardNumber} placeholder="6204430026865829"
              onChange={(e) => setUpiCardNumber(e.target.value)} spellCheck={false} />
          </Labeled>
        )}

        {scenario === "refund" && (
          <Labeled label="REFUND PARTS (₹, comma-separated - blank = one full refund)">
            <input className="input" value={refundParts} placeholder="e.g. 1000, 1500, 2500"
              onChange={(e) => setRefundParts(e.target.value)} spellCheck={false} />
            <PartsHint parts={parts} total={partsTotal} original={Number(amount)} />
          </Labeled>
        )}

        {scenario === "refund_later" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {isUpi ? (
                <Labeled label="EXPENSE TXN UNIQUE ID">
                  <input className="input" value={linkTxnId} placeholder="transactionUniqueId of the expense"
                    onChange={(e) => setLinkTxnId(e.target.value)} spellCheck={false} />
                </Labeled>
              ) : (
                <Labeled label="EXPENSE RRN">
                  <input className="input" value={linkRrn} placeholder="rrn of the settled expense"
                    onChange={(e) => setLinkRrn(e.target.value)} spellCheck={false} />
                </Labeled>
              )}
              <Labeled label="ALREADY REFUNDED (₹, optional)">
                <input className="input" type="number" value={alreadyRefunded} placeholder="0"
                  onChange={(e) => setAlreadyRefunded(e.target.value)} />
              </Labeled>
            </div>
            <Labeled label="REFUND AMOUNT(S) (₹, comma-separated - one refund each)">
              <input className="input" value={refundParts} placeholder="e.g. 1000 or 500, 700"
                onChange={(e) => setRefundParts(e.target.value)} spellCheck={false} />
              <PartsHint parts={parts} total={partsTotal} original={Number(amount)}
                already={Number(alreadyRefunded) || 0} />
            </Labeled>
          </>
        )}

        {showEndpointFields && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Labeled label="AUTH CALLBACK URL">
              <input className="input" value={authUrl}
                placeholder="https://<host>/api/v1/callbacks/pinelabs-authorize"
                onChange={(e) => setAuthUrl(e.target.value)} spellCheck={false} />
            </Labeled>
            <Labeled label="NOTIFICATION CALLBACK URL">
              <input className="input" value={notifUrl}
                placeholder="https://<host>/api/v1/callbacks/pinelabs-txn-notifications"
                onChange={(e) => setNotifUrl(e.target.value)} spellCheck={false} />
            </Labeled>
          </div>
        )}

        {scenario === "decline" && (
          <div
            style={{
              fontSize: 11,
              color: "var(--warn)",
              background: "var(--warn-dim)",
              border: "1px solid var(--warn)",
              padding: "8px 10px",
              lineHeight: 1.5,
            }}
          >
            ⚠ A decline can't be forced from the payload. Use an amount above the
            card/limit, or target a card configured to reject (block policy / low
            budget) in the controller.
          </div>
        )}
      </div>

      {/* run */}
      <button
        onClick={run}
        className="btn btn-primary"
        disabled={busy || !canRun}
        style={{ width: "100%", padding: "12px", opacity: busy || !canRun ? 0.5 : 1 }}
      >
        {busy ? "RUNNING SIMULATION…" : "▶  RUN SIMULATION"}
      </button>

      {error && (
        <div
          style={{
            marginTop: 14, fontSize: 11, color: "var(--danger)",
            fontFamily: "JetBrains Mono, monospace",
            background: "var(--danger-dim)", border: "1px solid var(--danger)",
            padding: "8px 10px",
          }}
        >
          {error}
        </div>
      )}

      {/* results timeline */}
      {result && (
        <div style={{ marginTop: 24 }}>
          <div
            style={{
              display: "flex", alignItems: "center", gap: 10, marginBottom: 12,
            }}
          >
            {stepDot(result.ok)}
            <span
              style={{
                fontSize: 12, fontFamily: "JetBrains Mono, monospace",
                fontWeight: 700, color: result.ok ? "var(--ok)" : "var(--danger)",
                textTransform: "uppercase", letterSpacing: "0.08em",
              }}
            >
              {result.ok
                ? (scenario === "settle" || scenario === "refund" || scenario === "refund_later"
                    ? "Callbacks sent — confirm in Volopay"
                    : "Simulation succeeded")
                : "Simulation did not fully succeed"}
            </span>
            {result.link_key && (
              <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "JetBrains Mono, monospace" }}>
                {result.link_key.type}: {String(result.link_key.value)}
              </span>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {result.steps.map((s, i) => <StepCard key={i} res={s} />)}
          </div>
          {result.warnings?.map((w, i) => (
            <div key={i} style={{ fontSize: 11, color: "var(--warn)", marginTop: 10, lineHeight: 1.5 }}>
              ⚠ {w}
            </div>
          ))}
          {result.note && (
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 12, lineHeight: 1.5 }}>
              {result.note}
            </div>
          )}
        </div>
      )}

      {/* send more partial refunds against the last settled expense, any time */}
      {expense && (
        <RefundLaterPanel
          expense={expense}
          amount={followAmt}
          setAmount={setFollowAmt}
          busy={followBusy}
          error={followError}
          result={followResult}
          onSend={refundMore}
          onClear={() => { remember(null); setFollowResult(null); setFollowError(""); }}
        />
      )}
    </div>
  );
}

function PartsHint({ parts, total, original, already = 0 }) {
  if (parts === null) {
    return <span style={{ fontSize: 10.5, color: "var(--danger)" }}>Enter positive numbers separated by commas.</span>;
  }
  if (!parts.length) return null;
  const over = original > 0 && already + total > original + 0.005;
  return (
    <span style={{ fontSize: 10.5, color: over ? "var(--warn)" : "var(--text-muted)", fontFamily: "JetBrains Mono, monospace" }}>
      {parts.length} refund{parts.length > 1 ? "s" : ""} · total ₹{money(total)}
      {original > 0 && ` of ₹${money(original)}`}
      {already > 0 && ` (₹${money(already)} already refunded)`}
      {over && " - exceeds the original amount"}
    </span>
  );
}

function RefundLaterPanel({ expense, amount, setAmount, busy, error, result, onSend, onClear }) {
  const remaining = Math.max(0, expense.original - expense.refunded);
  const amt = Number(amount);
  const over = amt > remaining + 0.005;
  const rail = expense.txnType === "upi" ? "UPI" : "CARD";
  const key = expense.txnType === "upi"
    ? `txnUniqueId ${expense.link.txn_unique_id}`
    : `rrn ${expense.link.rrn}`;
  return (
    <div className="panel" style={{ marginTop: 24, padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontSize: 12, fontFamily: "JetBrains Mono, monospace", fontWeight: 700,
          textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-primary)", flex: 1 }}>
          Refund this expense later
        </span>
        <button className="btn" onClick={onClear} disabled={busy}
          style={{ fontSize: 10, border: "1px solid var(--border-strong)", color: "var(--text-muted)" }}>
          FORGET
        </button>
      </div>
      <div style={{ fontSize: 11, fontFamily: "JetBrains Mono, monospace", color: "var(--text-muted)", lineHeight: 1.6 }}>
        {rail} · {key}<br />
        original ₹{money(expense.original)} · refunded ₹{money(expense.refunded)} ·{" "}
        <span style={{ color: remaining > 0 ? "var(--ok)" : "var(--warn)" }}>remaining ₹{money(remaining)}</span>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        <Labeled label="PARTIAL REFUND (₹)">
          <input className="input" type="number" value={amount} placeholder={`up to ${money(remaining)}`}
            onChange={(e) => setAmount(e.target.value)} disabled={busy} />
        </Labeled>
        <button className="btn btn-primary" onClick={onSend} disabled={busy || !(amt > 0)}
          style={{ whiteSpace: "nowrap", marginBottom: 1, opacity: busy || !(amt > 0) ? 0.5 : 1 }}>
          {busy ? "SENDING…" : "SEND REFUND"}
        </button>
      </div>
      {over && amt > 0 && (
        <div style={{ fontSize: 11, color: "var(--warn)" }}>
          ⚠ More than the remaining ₹{money(remaining)} - will be sent anyway to test over-refund handling.
        </div>
      )}
      {error && (
        <div style={{ fontSize: 11, color: "var(--danger)", fontFamily: "JetBrains Mono, monospace" }}>{error}</div>
      )}
      {result && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {result.steps.map((st, i) => <StepCard key={i} res={st} />)}
          {result.warnings?.map((w, i) => (
            <div key={i} style={{ fontSize: 11, color: "var(--warn)" }}>⚠ {w}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function Labeled({ label, children }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}
