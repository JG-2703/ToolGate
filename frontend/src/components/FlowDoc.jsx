// Small presentational kit for the "how the flow works" doc pages.
// Pure display — no data fetching, no state beyond the in-page nav.
import { useState } from "react";

const MONO = "JetBrains Mono, monospace";

const KIND = {
  info:   { c: "var(--info)",   bg: "var(--info-dim)",   icon: "i" },
  ok:     { c: "var(--ok)",     bg: "var(--ok-dim)",     icon: "✓" },
  warn:   { c: "var(--warn)",   bg: "var(--warn-dim)",   icon: "!" },
  danger: { c: "var(--danger)", bg: "var(--danger-dim)", icon: "✗" },
};

export function DocPage({ title, subtitle, sections, children }) {
  const jump = (id) =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "32px 24px 80px" }}>
      <h1
        style={{
          fontSize: 15, fontFamily: MONO, fontWeight: 700, letterSpacing: "0.1em",
          textTransform: "uppercase", color: "var(--text-primary)", textAlign: "center",
          marginBottom: 6,
        }}
      >
        {title}
      </h1>
      <p style={{ textAlign: "center", fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6, margin: "0 auto 20px", maxWidth: 640 }}>
        {subtitle}
      </p>
      {sections && (
        <div
          className="panel"
          style={{ padding: "10px 14px", display: "flex", flexWrap: "wrap", gap: "6px 14px", marginBottom: 28 }}
        >
          <span style={{ fontSize: 10, fontFamily: MONO, color: "var(--text-muted)", letterSpacing: "0.1em" }}>
            ON THIS PAGE
          </span>
          {sections.map(([id, label]) => (
            <button
              key={id}
              onClick={() => jump(id)}
              style={{ background: "none", border: "none", cursor: "pointer", padding: 0, fontSize: 11.5, fontFamily: MONO, color: "var(--info)" }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

export function Section({ id, n, title, children }) {
  return (
    <section id={id} style={{ marginBottom: 36, scrollMarginTop: 64 }}>
      <h2
        style={{
          display: "flex", alignItems: "center", gap: 10, fontSize: 13, fontFamily: MONO,
          fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase",
          color: "var(--text-primary)", margin: "0 0 12px",
          paddingBottom: 8, borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        {n != null && (
          <span style={{ fontSize: 10, color: "var(--accent)", background: "var(--accent-glow)", border: "1px solid var(--accent)", padding: "1px 7px" }}>
            {String(n).padStart(2, "0")}
          </span>
        )}
        {title}
      </h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>
    </section>
  );
}

export function P({ children }) {
  return <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.7, color: "var(--text-secondary)" }}>{children}</p>;
}

export function H3({ children }) {
  return (
    <h3 style={{ margin: "6px 0 0", fontSize: 12, fontFamily: MONO, fontWeight: 700, color: "var(--text-primary)", letterSpacing: "0.04em" }}>
      {children}
    </h3>
  );
}

// Inline code chip.
export function C({ children }) {
  return (
    <code style={{ fontFamily: MONO, fontSize: 12, color: "var(--text-primary)", background: "var(--bg-surface-2)", border: "1px solid var(--border-subtle)", padding: "0 5px" }}>
      {children}
    </code>
  );
}

export function List({ items }) {
  return (
    <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
      {items.map((it, i) => (
        <li key={i} style={{ fontSize: 13.5, lineHeight: 1.65, color: "var(--text-secondary)" }}>{it}</li>
      ))}
    </ul>
  );
}

export function Callout({ kind = "info", title, children }) {
  const k = KIND[kind];
  return (
    <div style={{ display: "flex", gap: 12, background: k.bg, border: `1px solid ${k.c}`, padding: "11px 14px" }}>
      <span style={{ flex: "0 0 auto", width: 18, height: 18, borderRadius: "50%", border: `1px solid ${k.c}`, color: k.c, fontSize: 11, fontFamily: MONO, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
        {k.icon}
      </span>
      <div style={{ fontSize: 13, lineHeight: 1.65, color: "var(--text-secondary)" }}>
        {title && <div style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: k.c, marginBottom: 3 }}>{title}</div>}
        {children}
      </div>
    </div>
  );
}

// A JSON/text example with a caption. `data` objects are pretty-printed.
export function Example({ title, data, note }) {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return (
    <div>
      {title && <div className="label" style={{ marginBottom: 5 }}>{title}</div>}
      <pre
        style={{
          margin: 0, background: "var(--bg-base)", border: "1px solid var(--border-subtle)",
          padding: "10px 12px", fontSize: 11, lineHeight: 1.55, fontFamily: MONO,
          color: "var(--text-secondary)", overflowX: "auto",
        }}
      >
        {text}
      </pre>
      {note && <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 5, lineHeight: 1.5 }}>{note}</div>}
    </div>
  );
}

export function Table({ head, rows, mono = [] }) {
  return (
    <div style={{ overflowX: "auto", border: "1px solid var(--border-subtle)" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead>
          <tr style={{ background: "var(--bg-surface-2)" }}>
            {head.map((h) => (
              <th key={h} style={{ textAlign: "left", padding: "7px 10px", fontFamily: MONO, fontSize: 10, letterSpacing: "0.08em", color: "var(--text-muted)", fontWeight: 700, whiteSpace: "nowrap", borderBottom: "1px solid var(--border-subtle)" }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} style={{ borderTop: i ? "1px solid var(--border-subtle)" : "none" }}>
              {r.map((cell, j) => (
                <td key={j} style={{ padding: "7px 10px", verticalAlign: "top", lineHeight: 1.5, color: j === 0 ? "var(--text-primary)" : "var(--text-secondary)", fontFamily: mono.includes(j) ? MONO : "inherit", fontSize: mono.includes(j) ? 11.5 : 12.5 }}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Two-way toggle used to flip between variants (e.g. Card / UPI) on one page.
export function Tabs({ tabs, initial = 0, children }) {
  const [i, setI] = useState(initial);
  return (
    <div>
      <div style={{ display: "flex", gap: 0, marginBottom: 12, border: "1px solid var(--border-strong)", width: "fit-content" }}>
        {tabs.map((t, idx) => (
          <button
            key={t}
            onClick={() => setI(idx)}
            style={{ padding: "6px 14px", cursor: "pointer", border: "none", borderRight: idx < tabs.length - 1 ? "1px solid var(--border-strong)" : "none", background: i === idx ? "var(--accent)" : "transparent", color: i === idx ? "#fff" : "var(--text-muted)", fontFamily: MONO, fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}
          >
            {t}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>{children(i)}</div>
    </div>
  );
}

// Sequence diagram. actors: ["A","B"]; steps: [{from,to,label,note,kind}]
//  - from !== to  → arrow with label above (kind colours it; dashed = async)
//  - from === to  → a note bubble beside that actor's lifeline ("what happens inside")
export function Sequence({ actors, steps }) {
  const W = 780;
  const pad = 110;
  const gap = actors.length > 1 ? (W - pad * 2) / (actors.length - 1) : 0;
  const x = (name) => pad + actors.indexOf(name) * gap;
  const top = 64;
  const rowH = 58;
  const H = top + steps.length * rowH + 14;
  const colour = (k) => (KIND[k] || KIND.info).c;
  const kinds = [...new Set(steps.map((s) => s.kind || "info"))];

  return (
    <div className="panel-2" style={{ padding: "6px 0", overflowX: "auto" }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 620, display: "block" }} role="img" aria-label="Sequence diagram">
        <defs>
          {kinds.map((k) => (
            <marker key={k} id={`arr-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0 L10 5 L0 10 z" style={{ fill: colour(k) }} />
            </marker>
          ))}
        </defs>
        {actors.map((a) => (
          <g key={a}>
            <rect x={x(a) - 88} y={10} width={176} height={30} rx={3} style={{ fill: "var(--bg-elevated)", stroke: "var(--border-strong)" }} />
            <text x={x(a)} y={29} textAnchor="middle" style={{ fill: "var(--text-primary)", fontFamily: MONO, fontSize: 11, fontWeight: 700 }}>
              {a}
            </text>
            <line x1={x(a)} y1={40} x2={x(a)} y2={H - 6} style={{ stroke: "var(--border-strong)", strokeDasharray: "3 4" }} />
          </g>
        ))}
        {steps.map((s, i) => {
          const y = top + i * rowH + 26;
          const k = s.kind || "info";
          if (s.from === s.to) {
            // note bubble sits right of the lifeline; flip left when it would run off the edge
            const bw = 250;
            const fitsRight = x(s.from) + 10 + bw <= W - 8;
            const bx = fitsRight ? x(s.from) + 10 : x(s.from) - 10 - bw;
            return (
              <g key={i}>
                <rect x={bx} y={y - 20} width={bw} height={40} rx={3} style={{ fill: "var(--bg-surface)", stroke: colour(k), strokeDasharray: "4 3" }} />
                <text x={bx + 10} y={y - 4} style={{ fill: colour(k), fontFamily: MONO, fontSize: 10.5, fontWeight: 700 }}>{s.label}</text>
                {s.note && <text x={bx + 10} y={y + 11} style={{ fill: "var(--text-muted)", fontFamily: MONO, fontSize: 9.5 }}>{s.note}</text>}
              </g>
            );
          }
          const x1 = x(s.from);
          const x2 = x(s.to);
          return (
            <g key={i}>
              <line x1={x1} y1={y} x2={x2 + (x2 > x1 ? -2 : 2)} y2={y} markerEnd={`url(#arr-${k})`} style={{ stroke: colour(k), strokeWidth: 1.6, strokeDasharray: s.dashed ? "5 4" : "none" }} />
              <text x={(x1 + x2) / 2} y={y - 8} textAnchor="middle" style={{ fill: "var(--text-primary)", fontFamily: MONO, fontSize: 10.5, fontWeight: 700 }}>{s.label}</text>
              {s.note && <text x={(x1 + x2) / 2} y={y + 15} textAnchor="middle" style={{ fill: "var(--text-muted)", fontFamily: MONO, fontSize: 9.5 }}>{s.note}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// Horizontal chain of states, e.g. unsettled → settled.
export function StateChain({ states }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      {states.map((s, i) => (
        <span key={i} style={{ display: "contents" }}>
          {i > 0 && <span style={{ color: "var(--text-muted)", fontFamily: MONO, fontSize: 12 }}>{s.via ? `—${s.via}→` : "→"}</span>}
          <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, padding: "3px 9px", color: (KIND[s.kind] || KIND.info).c, background: (KIND[s.kind] || KIND.info).bg, border: `1px solid ${(KIND[s.kind] || KIND.info).c}` }}>
            {s.name}
          </span>
        </span>
      ))}
    </div>
  );
}
