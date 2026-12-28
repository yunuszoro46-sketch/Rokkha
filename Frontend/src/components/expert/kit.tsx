"use client";

// The small set of charts and controls the expert page is made of. Each chart has a hover (or keyboard-free touch) readout
// and a data table behind it. Colours were checked for colour blindness: one colour always means the same thing.

import React, { useEffect, useId, useRef, useState } from "react";
import localFont from "next/font/local";
import { Pause, Play, RotateCcw } from "lucide-react";
import { toBnNum } from "@/lib/translations";
import { FORMULAS, type FormulaName } from "./formulas";

// Without a maths font, brackets and root signs do not grow with what they hold (phones and Linux often have none).
const mathFont = localFont({ src: "../../app/fonts/stix-two-math.woff2", preload: false, display: "swap" });

export const C = { model: "#0B8A5C", water: "#2F74B5", simple: "#C2602B", sky: "#7D5BA6", quiet: "#A9B3AC", grid: "#E6DFD1", ink: "#344B45", watch: "#E9B949", alert: "#B3392D" };
const FONT = "var(--font-plex-mono), ui-monospace, monospace";

export interface Lang { bn: boolean; tr: (en: string, bn: string) => string; n: (v: number | string) => string }
export const makeLang = (bn: boolean): Lang => ({ bn, tr: (en, b) => (bn ? b : en), n: (v) => (bn ? toBnNum(v) : String(v)) });
export const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;

export const Card: React.FC<{ title: string; lead?: React.ReactNode; note?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, lead, note, right, children, className = "" }) => {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`min-w-0 rounded-2xl border border-rk-line bg-white p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 id={id} className="text-[17px] font-extrabold leading-snug text-rk-forest">{title}</h3>
        {right}
      </div>
      {lead && <p className="mt-1.5 max-w-3xl text-[14px] leading-relaxed text-rk-ink">{lead}</p>}
      <div className="mt-4">{children}</div>
      {note && <p className="mt-3 border-t border-rk-line pt-3 text-[12.5px] leading-relaxed text-rk-muted">{note}</p>}
    </section>
  );
};

/** A formula, drawn by the browser itself (MathML). The strings are our own, from formulas.ts. */
export const Formula: React.FC<{ name: FormulaName; children?: React.ReactNode }> = ({ name, children }) => (
  <figure className="m-0 min-w-0 rounded-xl bg-rk-page px-4 py-3">
    <div className={`${mathFont.className} overflow-x-auto py-1 text-[17px] text-rk-forest [&_math]:[font-family:inherit]`} dangerouslySetInnerHTML={{ __html: FORMULAS[name] }} />
    {children && <figcaption className="mt-1.5 text-[12.5px] leading-relaxed text-rk-muted">{children}</figcaption>}
  </figure>
);

export const Stat: React.FC<{ value: string; label: string; color?: string }> = ({ value, label, color }) => (
  <div className="min-w-0 rounded-xl border border-rk-line bg-white px-3.5 py-3">
    <div className="flex items-center gap-2 text-[23px] font-extrabold leading-tight tabular-nums text-rk-forest">
      {color && <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: color }} />}{value}
    </div>
    <div className="mt-0.5 text-[12.5px] leading-snug text-rk-muted">{label}</div>
  </div>
);

export const Choice = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
    {options.map((o) => (
      <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
        className={`min-h-10 rounded-full border px-3.5 text-[13px] font-semibold ${value === o.id ? "border-rk-brand bg-rk-brand text-white" : "border-rk-line bg-white text-rk-ink hover:bg-rk-secondary"}`}>
        {o.label}
      </button>
    ))}
  </div>
);

export const Slider: React.FC<{ label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }> = ({ label, value, min, max, step, show, onChange }) => (
  <label className="block min-w-0 text-[13px] text-rk-ink">
    <span className="flex items-baseline justify-between gap-2"><span className="font-semibold">{label}</span><span className="font-mono text-[12.5px] tabular-nums text-rk-forest">{show}</span></span>
    <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 h-7 w-full cursor-pointer accent-[#247A5B]" />
  </label>
);

/** A position that moves from 0 to `last`. Only when somebody presses play; it starts at the end, so nothing is hidden. */
export function usePlayer(last: number, perSecond: number, key: string) {
  const [at, setAt] = useState(last);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { setAt(last); setPlaying(false); }, [key, last]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let from: number | null = null;
    const begin = at >= last ? 0 : at;
    const step = (now: number) => {
      from ??= now;
      const next = Math.min(last, begin + Math.floor(((now - from) / 1000) * perSecond));
      setAt(next);
      if (next >= last) setPlaying(false); else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` is only read when play is pressed
  }, [playing, last, perSecond]);
  return { at, playing, toggle: () => setPlaying((p) => !p), set: (v: number) => { setPlaying(false); setAt(v); } };
}

export const PlayBar: React.FC<{ player: ReturnType<typeof usePlayer>; last: number; label: string; show: string; L: Lang }> = ({ player, last, label, show, L }) => (
  <div className="flex items-center gap-3">
    <button type="button" onClick={player.toggle} aria-label={player.playing ? L.tr("Pause", "থামান") : L.tr("Play", "চালান")} className="inline-flex h-11 min-w-[104px] items-center justify-center gap-2 rounded-xl bg-rk-brand px-4 text-[14px] font-bold text-white hover:bg-rk-brand-strong">
      {player.playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : player.at >= last ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
      {player.playing ? L.tr("Pause", "থামান") : L.tr("Play", "চালান")}
    </button>
    <input type="range" aria-label={label} aria-valuetext={show} min={0} max={last} step={1} value={player.at} onChange={(e) => player.set(Number(e.target.value))} className="h-7 min-w-0 flex-1 cursor-pointer accent-[#247A5B]" />
    <span className="w-[92px] shrink-0 text-right font-mono text-[12.5px] tabular-nums text-rk-forest">{show}</span>
  </div>
);

/** The chart's own width, so text stays the same size on a phone and on a desk. */
function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const seen = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, []);
  return [ref, w];
}

export const Key: React.FC<{ items: { label: string; color: string; dash?: boolean; dot?: boolean }[] }> = ({ items }) => (
  <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-rk-ink">
    {items.map((i) => (
      <li key={i.label} className="inline-flex items-center gap-1.5">
        <span aria-hidden="true" className={i.dot ? "h-2.5 w-2.5 rounded-full" : "h-[3px] w-4 rounded"} style={{ background: i.dash ? `repeating-linear-gradient(90deg,${i.color} 0 5px,transparent 5px 8px)` : i.color }} />{i.label}
      </li>
    ))}
  </ul>
);

export interface Line { label: string; color: string; points: [number, number | null][]; dash?: boolean; step?: boolean; area?: boolean }
export interface PlotProps {
  caption: string; lines?: Line[]; dots?: { label: string; color: string; points: [number, number][]; r?: number }[];
  bars?: { label: string; color: string; points: [number, number | null][] };
  x: [number, number]; y: [number, number]; xTicks: number[]; yTicks: number[];
  fx?: (v: number) => string; fy?: (v: number) => string; xLabel?: string; yLabel?: string; height?: number;
  rules?: { y?: number; x?: number; label: string; color: string }[];
  mark?: { x: number; y: number; color: string } | null; until?: number; tip?: (x: number) => string[] | null; legend?: boolean; table?: boolean; L: Lang;
}

/** Lines, areas, columns and dots on one pair of axes, with a readout that follows the pointer. */
export const Plot: React.FC<PlotProps> = ({ caption, lines = [], dots = [], bars, x, y, xTicks, yTicks, fx = String, fy = String, xLabel, yLabel, height = 220, rules = [], mark, until = Infinity, tip, legend = true, table = true, L }) => {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const P = { l: 46, r: 14, t: yLabel ? 22 : 10, b: xLabel ? 40 : 24 };
  const X = (v: number) => P.l + ((v - x[0]) / (x[1] - x[0])) * (W - P.l - P.r);
  const Y = (v: number) => P.t + (1 - (v - y[0]) / (y[1] - y[0])) * (height - P.t - P.b);
  const draw = (line: Line) => {
    let d = "", last: number | null = null, first: number | null = null, end = 0;
    for (const [px, py] of line.points) {
      if (px > until) break;
      if (py == null) { last = null; continue; }
      if (last == null) { d += `M${X(px).toFixed(1)} ${Y(py).toFixed(1)}`; first ??= px; }
      else d += (line.step ? `H${X(px).toFixed(1)}V${Y(py).toFixed(1)}` : `L${X(px).toFixed(1)} ${Y(py).toFixed(1)}`);
      last = py; end = px;
    }
    return { d, area: line.area && first != null ? `${d}L${X(end).toFixed(1)} ${Y(y[0])}L${X(first).toFixed(1)} ${Y(y[0])}Z` : "" };
  };
  const nearest = (pts: [number, number | null][], v: number) => pts.reduce<[number, number | null] | null>((b, p) => (p[0] <= until && (!b || Math.abs(p[0] - v) < Math.abs(b[0] - v)) ? p : b), null);
  const readout = hover == null ? null : tip ? tip(hover) : (() => {
    const all = [...(bars ? [bars] : []), ...lines];
    const at = nearest(all.flatMap((s) => s.points), hover);
    return at ? [fx(at[0]), ...all.map((s) => { const p = nearest(s.points, at[0]); return p && p[1] != null ? `${s.label}: ${fy(p[1])}` : ""; }).filter(Boolean)] : null;
  })();
  const named = [...(bars ? [{ label: bars.label, color: bars.color, dot: false, dash: false }] : []), ...lines, ...dots.map((d) => ({ ...d, dot: true, dash: false }))];
  const barWidth = bars ? Math.max(1.5, Math.min(26, (W - P.l - P.r) / bars.points.length - 2)) : 0;
  return (
    <div ref={ref} className="min-w-0">
      {legend && named.length > 1 && <Key items={named} />}
      <div className="relative">
        <svg width={W} height={height} role="img" aria-label={caption} className="block touch-pan-y select-none"
          onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); const v = x[0] + ((e.clientX - b.left - P.l) / (W - P.l - P.r)) * (x[1] - x[0]); setHover(v >= x[0] - (x[1] - x[0]) * 0.03 && v <= x[1] + (x[1] - x[0]) * 0.03 ? v : null); }}
          onPointerLeave={() => setHover(null)}>
          {yTicks.map((t) => <g key={t}><line x1={P.l} x2={W - P.r} y1={Y(t)} y2={Y(t)} stroke={C.grid} /><text x={P.l - 7} y={Y(t) + 3.5} textAnchor="end" fontSize="11" fill={C.ink} fontFamily={FONT}>{fy(t)}</text></g>)}
          {xTicks.map((t) => <text key={t} x={X(t)} y={height - P.b + 16} textAnchor="middle" fontSize="11" fill={C.ink} fontFamily={FONT}>{fx(t)}</text>)}
          {yLabel && <text x={2} y={12} fontSize="11.5" fill={C.ink}>{yLabel}</text>}
          {xLabel && <text x={(P.l + W - P.r) / 2} y={height - 5} textAnchor="middle" fontSize="11.5" fill={C.ink}>{xLabel}</text>}
          {bars?.points.map(([bx, by]) => (by == null || bx > until ? null : <rect key={bx} x={X(bx) - barWidth / 2} y={Y(by)} width={barWidth} height={Math.max(0, Y(y[0]) - Y(by))} rx={barWidth > 8 ? 3 : 0} fill={bars.color} />))}
          {lines.map((l) => { const p = draw(l); return <g key={l.label}>{p.area && <path d={p.area} fill={l.color} opacity="0.13" />}<path d={p.d} fill="none" stroke={l.color} strokeWidth="2.2" strokeLinejoin="round" strokeDasharray={l.dash ? "6 4" : undefined} /></g>; })}
          {rules.map((r) => (r.y != null
            ? <g key={r.label}><line x1={P.l} x2={W - P.r} y1={Y(r.y)} y2={Y(r.y)} stroke={r.color} strokeWidth="1.5" strokeDasharray="4 4" /><text x={P.l + 6} y={Y(r.y) - 4} fontSize="11" fontWeight="600" fill={C.ink} stroke="#fff" strokeWidth="3" paintOrder="stroke">{r.label}</text></g>
            : <g key={r.label}><line x1={X(r.x!)} x2={X(r.x!)} y1={P.t} y2={height - P.b} stroke={r.color} strokeWidth="1.5" strokeDasharray="4 4" /><text x={X(r.x!) + (X(r.x!) > W * 0.7 ? -5 : 5)} y={P.t + 11} textAnchor={X(r.x!) > W * 0.7 ? "end" : "start"} fontSize="11" fontWeight="600" fill={C.ink} stroke="#fff" strokeWidth="3" paintOrder="stroke">{r.label}</text></g>))}
          {dots.map((s) => s.points.map(([dx, dy], i) => (dx > until ? null : <circle key={`${s.label}${i}`} cx={X(dx)} cy={Y(dy)} r={s.r ?? 4.5} fill={s.color} stroke="#fff" strokeWidth="1.6" />)))}
          {hover != null && readout && <line x1={X(hover)} x2={X(hover)} y1={P.t} y2={height - P.b} stroke={C.ink} opacity="0.35" />}
          {mark && <g><circle cx={X(mark.x)} cy={Y(mark.y)} r="11" fill={mark.color} opacity="0.2" /><circle cx={X(mark.x)} cy={Y(mark.y)} r="6" fill={mark.color} stroke="#fff" strokeWidth="2" /></g>}
        </svg>
        {hover != null && readout && (
          <div className="pointer-events-none absolute top-1 z-10 max-w-[230px] rounded-lg border border-rk-line bg-white px-2.5 py-1.5 text-[12px] leading-snug text-rk-ink shadow-md" style={X(hover) > W / 2 ? { right: W - X(hover) + 10 } : { left: X(hover) + 10 }}>
            {readout.map((line, i) => <div key={i} className={i ? "" : "font-bold text-rk-forest"}>{line}</div>)}
          </div>
        )}
      </div>
      {table && <TableView L={L} caption={caption} head={[xLabel ?? "", ...(bars ? [bars.label] : []), ...lines.map((l) => l.label)]}
        rows={(bars ?? lines[0])?.points.map(([px], i) => [fx(px), ...[...(bars ? [bars] : []), ...lines].map((s) => { const v = s.points[i]?.[0] === px ? s.points[i][1] : nearest(s.points, px)?.[1]; return v == null ? "–" : fy(v); })]) ?? []} />}
    </div>
  );
};

export const TableView: React.FC<{ L: Lang; caption: string; head: string[]; rows: (string | number)[][] }> = ({ L, caption, head, rows }) => {
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-1.5 text-[12.5px] text-rk-muted" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="inline-flex min-h-8 cursor-pointer items-center">{L.tr("Show the numbers", "সংখ্যাগুলো দেখুন")}</summary>
      {open && (
        <div className="max-h-64 overflow-auto rounded-lg border border-rk-line" tabIndex={0} role="region" aria-label={caption}>
          <table className="w-full text-left text-[12px] text-rk-ink">
            <thead className="sticky top-0 bg-rk-page"><tr>{head.map((h, i) => <th key={i} scope="col" className="px-2.5 py-1.5 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-rk-line">{r.map((c, j) => <td key={j} className="px-2.5 py-1 font-mono tabular-nums">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </details>
  );
};

/** Parts of a whole: a ring with its total in the middle and every part named beside it. */
export const Donut: React.FC<{ caption: string; middle: string; under: string; parts: { label: string; value: number; color: string; show: string }[] }> = ({ caption, middle, under, parts }) => {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const R = 54, around = 2 * Math.PI * R;
  let start = 0;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <svg viewBox="0 0 150 150" className="h-[150px] w-[150px] shrink-0" role="img" aria-label={`${caption}: ${parts.map((p) => `${p.label} ${p.show}`).join(", ")}`}>
        {parts.map((p) => {
          const long = (p.value / total) * around, gap = parts.filter((q) => q.value > 0).length > 1 ? 2 : 0;
          const ring = <circle key={p.label} cx="75" cy="75" r={R} fill="none" stroke={p.color} strokeWidth="22" strokeDasharray={`${Math.max(0, long - gap)} ${around}`} strokeDashoffset={-start} transform="rotate(-90 75 75)" style={{ transition: "stroke-dasharray .35s, stroke-dashoffset .35s" }}><title>{`${p.label}: ${p.show}`}</title></circle>;
          start += long;
          return ring;
        })}
        <text x="75" y="75" textAnchor="middle" fontSize="21" fontWeight="800" fill="#173D32">{middle}</text>
        <text x="75" y="92" textAnchor="middle" fontSize="10.5" fill="#4F5F53">{under}</text>
      </svg>
      <ul className="min-w-0 flex-1 space-y-1.5 text-[13px] text-rk-ink">
        {parts.map((p) => <li key={p.label} className="flex items-start gap-2"><span aria-hidden="true" className="mt-1 h-3 w-3 shrink-0 rounded-[4px]" style={{ background: p.color }} /><span><b className="tabular-nums text-rk-forest">{p.show}</b> {p.label}</span></li>)}
      </ul>
    </div>
  );
};

/** Named rows with a bar each. `second` draws a comparison bar under the first. */
export const Rows: React.FC<{ rows: { label: string; value: number | null; second?: number | null; show?: string; color?: string; strong?: boolean }[]; max: number; format: (v: number) => string; names?: [string, string]; colors?: [string, string]; none?: string }> = ({ rows, max, format, names, colors = [C.model, C.simple], none = "–" }) => (
  <div>
    {names && <Key items={names.map((label, i) => ({ label, color: colors[i] }))} />}
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,42%)_1fr] items-center gap-3 text-[13px]">
          <span className={`leading-snug ${r.strong ? "font-bold text-rk-forest" : "text-rk-ink"}`}>{r.label}</span>
          <span className="space-y-[2px]">
            {[r.value, ...(r.second !== undefined ? [r.second] : [])].map((v, i) => (
              <span key={i} className="flex items-center gap-2">
                <span className="h-[11px] rounded-r-[4px]" style={{ width: v == null ? 0 : `${Math.max(0.5, (Math.max(0, v) / max) * 74)}%`, background: i ? colors[1] : r.color ?? colors[0], transition: "width .3s" }} />
                <span className="font-mono text-[12px] tabular-nums text-rk-ink">{v == null ? none : i === 0 && r.show ? r.show : format(v)}</span>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  </div>
);

/** Relationships between inputs: blue = move together, orange = move opposite, pale = unrelated. */
export const HeatGrid: React.FC<{ names: string[]; values: number[][]; caption: string; L: Lang }> = ({ names, values, caption, L }) => {
  const [at, setAt] = useState<[number, number] | null>(null);
  const size = 24, left = 206;
  const paint = (v: number) => { const [r, g, b] = v >= 0 ? [47, 116, 181] : [194, 96, 43]; const k = Math.min(1, Math.abs(v)); const mix = (c: number) => Math.round(240 + (c - 240) * k); return `rgb(${mix(r)},${mix(g)},${mix(b)})`; };
  return (
    <div>
      <p className="min-h-[22px] text-[13px] text-rk-ink" aria-live="polite">
        {at ? <><b className="text-rk-forest">{names[at[0]]}</b> {L.tr("and", "ও")} <b className="text-rk-forest">{names[at[1]]}</b>: {L.n(values[at[0]][at[1]].toFixed(2))}</> : L.tr("Point at a square to read the pair.", "জোড়াটি পড়তে একটি ঘরে নির্দেশ করুন।")}
      </p>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
        <svg width={left + names.length * size + 4} height={names.length * size + 26} role="img" aria-label={caption} className="block" onPointerLeave={() => setAt(null)}>
          {names.map((name, i) => <g key={name}><text x={left - 8} y={i * size + 16} textAnchor="end" fontSize="11.5" fill={C.ink}>{`${L.n(i + 1)}. ${name}`}</text><text x={left + i * size + size / 2} y={names.length * size + 16} textAnchor="middle" fontSize="11" fill={C.ink} fontFamily={FONT}>{L.n(i + 1)}</text></g>)}
          {values.map((row, i) => row.map((v, j) => <rect key={`${i}-${j}`} x={left + j * size + 1} y={i * size + 1} width={size - 2} height={size - 2} rx="3" fill={paint(v)} stroke={at && at[0] === i && at[1] === j ? "#173D32" : "none"} strokeWidth="2" onPointerEnter={() => setAt([i, j])} onPointerDown={() => setAt([i, j])} />))}
        </svg>
      </div>
      <TableView L={L} caption={caption} head={["", ...names.map((_, i) => L.n(i + 1))]} rows={values.map((row, i) => [names[i], ...row.map((v) => L.n(v.toFixed(2)))])} />
    </div>
  );
};
