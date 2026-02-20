"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { addTrade, updateTrade, deleteTrade, askAiCoach } from "@/app/actions";
import type { Trade } from "@/lib/supabase";

// ─── Helpers ────────────────────────────────────────────────────────────────
const calcPnl = (t: Trade) =>
  (t.side === "SHORT" ? -1 : 1) * (t.exit_price - t.entry_price) * t.quantity;

const fmt = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(n);

const fmtPct = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(2) + "%";

const EMPTY_FORM = {
  symbol: "", side: "LONG" as "LONG" | "SHORT",
  entry_price: "", exit_price: "", quantity: "", date: "", notes: "", tags: "",
};

// ─── Ticker Icon ────────────────────────────────────────────────────────────
function TickerIcon({ symbol, size = 28 }: { symbol: string; size?: number }) {
  const [err, setErr] = useState(false);
  const sym = symbol?.toUpperCase();
  const cryptoSet = new Set(["BTC","ETH","SOL","BNB","XRP","DOGE","ADA","AVAX","MATIC","DOT","LINK","UNI","LTC","ATOM","NEAR","APT","OP","ARB","SUI","PEPE","SHIB","TON","TRX","HBAR","ALGO"]);
  const isCrypto = cryptoSet.has(sym);
  const url = isCrypto
    ? `https://s3-symbol-logo.tradingview.com/crypto/XTVCUSDT${sym}--big.svg`
    : `https://s3-symbol-logo.tradingview.com/${sym?.toLowerCase()}--big.svg`;
  const palette = ["#818cf8","#fb923c","#34d399","#60a5fa","#f472b6","#a78bfa","#2dd4bf","#facc15","#f87171","#a3e635","#38bdf8","#c084fc"];
  const bg = palette[(sym?.charCodeAt(0) || 65) % palette.length];

  if (err || !sym) return (
    <div style={{ width:size, height:size, borderRadius:"50%", background:`${bg}20`, border:`1.5px solid ${bg}50`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:size*0.36, fontWeight:700, color:bg, flexShrink:0, fontFamily:"'Syne',sans-serif" }}>
      {sym?.slice(0, sym.length > 3 ? 2 : sym.length) || "?"}
    </div>
  );
  return <img src={url} alt={sym} width={size} height={size} onError={() => setErr(true)} style={{ borderRadius:"50%", objectFit:"contain", flexShrink:0, background:"#10101e" }} />;
}

// ─── Main Component ──────────────────────────────────────────────────────────
export default function TradingJournal({ initialTrades }: { initialTrades: Trade[] }) {
  const [trades, setTrades] = useState<Trade[]>(initialTrades);
  const [view, setView] = useState<"dashboard"|"journal"|"analytics"|"ai">("dashboard");
  const [modal, setModal] = useState<null|"add"|"edit"|"delete">(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editId, setEditId] = useState<string|null>(null);
  const [deleteId, setDeleteId] = useState<string|null>(null);
  const [filter, setFilter] = useState({ side:"ALL", result:"ALL", search:"" });
  const [aiLoading, setAiLoading] = useState(false);
  const [aiChat, setAiChat] = useState<{role:string;content:string}[]>([]);
  const [aiInput, setAiInput] = useState("");
  const [sortCol, setSortCol] = useState("date");
  const [sortDir, setSortDir] = useState<"asc"|"desc">("desc");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string|null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior:"smooth" }); }, [aiChat]);

  // ── Stats ────────────────────────────────────────────────────────────────
  const allPnl = trades.map(calcPnl);
  const totalPnl = allPnl.reduce((a,b) => a+b, 0);
  const winners = trades.filter((_,i) => allPnl[i] > 0);
  const losers  = trades.filter((_,i) => allPnl[i] < 0);
  const winRate = trades.length ? (winners.length / trades.length) * 100 : null;
  const avgWin  = winners.length ? winners.reduce((a,t) => a+calcPnl(t), 0) / winners.length : null;
  const avgLoss = losers.length  ? losers.reduce((a,t)  => a+calcPnl(t), 0) / losers.length  : null;
  const profitFactor = avgWin && avgLoss ? Math.abs(avgWin / avgLoss) : null;
  const hasData = trades.length > 0;

  // ── Filter + Sort ─────────────────────────────────────────────────────────
  const filtered = trades
    .filter(t => {
      if (filter.side !== "ALL" && t.side !== filter.side) return false;
      if (filter.result === "WIN" && calcPnl(t) <= 0) return false;
      if (filter.result === "LOSS" && calcPnl(t) >= 0) return false;
      if (filter.search && !t.symbol.toLowerCase().includes(filter.search.toLowerCase())) return false;
      return true;
    })
    .sort((a,b) => {
      let va: any = (a as any)[sortCol], vb: any = (b as any)[sortCol];
      if (sortCol === "pnl") { va = calcPnl(a); vb = calcPnl(b); }
      if (["entry_price","exit_price","quantity"].includes(sortCol)) { va = +va; vb = +vb; }
      return sortDir === "asc" ? (va < vb ? -1 : va > vb ? 1 : 0) : (va > vb ? -1 : va < vb ? 1 : 0);
    });

  // ── CRUD handlers ─────────────────────────────────────────────────────────
  const openAdd    = () => { setForm(EMPTY_FORM); setError(null); setModal("add"); };
  const openEdit   = (t: Trade) => {
    setForm({ symbol:t.symbol, side:t.side, entry_price:String(t.entry_price), exit_price:String(t.exit_price), quantity:String(t.quantity), date:t.date, notes:t.notes, tags:(t.tags||[]).join(", ") });
    setEditId(t.id); setError(null); setModal("edit");
  };
  const openDelete = (id: string) => { setDeleteId(id); setModal("delete"); };

  const saveTrade = async () => {
    setSaving(true); setError(null);
    const payload = {
      symbol: form.symbol,
      side: form.side,
      entry_price: +form.entry_price,
      exit_price: +form.exit_price,
      quantity: +form.quantity,
      date: form.date,
      notes: form.notes,
      tags: form.tags ? form.tags.split(",").map(s=>s.trim()).filter(Boolean) : [],
    };
    try {
      if (modal === "add") {
        await addTrade(payload);
        // Optimistic: add temp trade; real data comes from server on next load
        setTrades(p => [...p, { ...payload, id: crypto.randomUUID(), user_id:"", created_at:"", updated_at:"" }]);
      } else if (editId) {
        await updateTrade(editId, payload);
        setTrades(p => p.map(t => t.id===editId ? { ...t, ...payload } : t));
      }
      setModal(null);
    } catch(e: any) {
      setError(e.message || "Something went wrong");
    }
    setSaving(false);
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    setSaving(true);
    try {
      await deleteTrade(deleteId);
      setTrades(p => p.filter(t => t.id !== deleteId));
      setModal(null);
    } catch(e: any) { setError(e.message); }
    setSaving(false);
  };

  const handleSort = (col: string) => {
    if (sortCol===col) setSortDir(d => d==="asc"?"desc":"asc");
    else { setSortCol(col); setSortDir("desc"); }
  };

  // ── AI Coach ──────────────────────────────────────────────────────────────
  const sendAiMsg = async () => {
    if (!aiInput.trim()) return;
    const userMsg = aiInput.trim(); setAiInput("");
    const newChat = [...aiChat, { role:"user", content:userMsg }];
    setAiChat(newChat); setAiLoading(true);
    const stats = `${trades.length} trades, PnL: ${fmt(totalPnl)}, WR: ${winRate?.toFixed(1)||"N/A"}%, Avg Win: ${avgWin?fmt(avgWin):"N/A"}, Avg Loss: ${avgLoss?fmt(avgLoss):"N/A"}, PF: ${profitFactor?.toFixed(2)||"N/A"}. Recent: ${JSON.stringify(trades.slice(-6).map(t=>({sym:t.symbol,side:t.side,pnl:calcPnl(t).toFixed(0),notes:t.notes})))}`;
    try {
      const reply = await askAiCoach(newChat, stats);
      setAiChat([...newChat, { role:"assistant", content:reply }]);
    } catch { setAiChat([...newChat, { role:"assistant", content:"Connection error." }]); }
    setAiLoading(false);
  };

  // ── Equity curve ──────────────────────────────────────────────────────────
  const equityCurve = (() => {
    let c = 0;
    return [...trades].sort((a,b) => a.date.localeCompare(b.date)).map(t => { c += calcPnl(t); return c; });
  })();
  const maxEq = Math.max(...equityCurve, 1), minEq = Math.min(...equityCurve, 0), eqRange = maxEq - minEq || 1;
  const W=560, H=90;
  const toX = (i: number) => equityCurve.length < 2 ? W/2 : (i/(equityCurve.length-1))*(W-32)+16;
  const toY = (y: number) => H-12 - ((y-minEq)/eqRange)*(H-20);
  const pathD = equityCurve.length > 1 ? "M "+equityCurve.map((y,i)=>`${toX(i).toFixed(1)},${toY(y).toFixed(1)}`).join(" L ") : "";
  const areaD = pathD ? pathD+` L ${toX(equityCurve.length-1).toFixed(1)},${H-12} L ${toX(0).toFixed(1)},${H-12} Z` : "";
  const curveCol = totalPnl >= 0 ? "#00e87a" : "#ff4d6d";

  const statCards = [
    { label:"Win Rate",      val: winRate !== null ? fmtPct(winRate) : "—",              sub: hasData ? `${winners.length} of ${trades.length} trades` : "No trades yet",    color: winRate !== null ? (winRate >= 50 ? "#00e87a" : "#ff4d6d") : "#4a4a68" },
    { label:"Avg Win",       val: avgWin  !== null ? fmt(avgWin)     : "—",              sub: hasData ? "per winning trade"   : "No wins yet",     color: avgWin  !== null ? "#00e87a" : "#4a4a68" },
    { label:"Avg Loss",      val: avgLoss !== null ? fmt(avgLoss)    : "—",              sub: hasData ? "per losing trade"    : "No losses yet",   color: avgLoss !== null ? "#ff4d6d" : "#4a4a68" },
    { label:"Profit Factor", val: profitFactor !== null ? profitFactor.toFixed(2)+"×" : "—", sub: hasData ? "reward / risk ratio" : "Need wins & losses", color: profitFactor !== null ? "#e8e8f5" : "#4a4a68" },
  ];

  const lbl = { fontSize:9, color:"#5a5a7a", letterSpacing:2, textTransform:"uppercase" as const };
  const sublbl = { fontSize:9, color:"#9090b0" };

  return (
    <div style={{ fontFamily:"'DM Mono',monospace", background:"#060610", minHeight:"100vh", color:"#e8e8f5" }}>
      <style>{`
        .nav-btn{background:none;border:none;border-bottom:2px solid transparent;color:#4a4a68;cursor:pointer;font-family:'DM Mono',monospace;font-size:9px;letter-spacing:2.5px;text-transform:uppercase;padding:0 14px;height:100%;transition:color 0.18s,border-color 0.18s;white-space:nowrap}
        .nav-btn:hover{color:#9090b0}
        .nav-btn.on{color:#e8e8f5;border-bottom-color:#00e87a}
        .card{background:#0c0c1a;border:1px solid #181830;border-radius:10px;transition:border-color 0.2s}
        .btn{border:none;border-radius:7px;cursor:pointer;font-family:'DM Mono',monospace;font-size:9px;letter-spacing:2px;text-transform:uppercase;padding:8px 16px;transition:all 0.15s;white-space:nowrap}
        .btn-primary{background:linear-gradient(135deg,#00e87a,#00c462);color:#020408;font-weight:600}
        .btn-primary:hover{filter:brightness(1.08);box-shadow:0 4px 20px #00e87a28;transform:translateY(-1px)}
        .btn-primary:disabled{opacity:0.3;transform:none;box-shadow:none;cursor:not-allowed}
        .btn-ghost{background:transparent;border:1px solid #222238;color:#6868a0}
        .btn-ghost:hover{border-color:#303050;color:#9090b0}
        .btn-danger{background:transparent;border:1px solid #ff4d6d30;color:#ff4d6daa}
        .btn-danger:hover{background:#ff4d6d0e;border-color:#ff4d6d55;color:#ff4d6d}
        .inp{background:#08080f;border:1px solid #1e1e32;border-radius:7px;color:#e8e8f5;font-family:'DM Mono',monospace;font-size:11px;padding:9px 12px;width:100%;outline:none;transition:border-color 0.18s,box-shadow 0.18s}
        .inp::placeholder{color:#4a4a68}
        .inp:focus{border-color:#00e87a55;box-shadow:0 0 0 3px #00e87a09}
        textarea.inp{resize:vertical;min-height:68px;line-height:1.6}
        select.inp option{background:#08080f;color:#e8e8f5}
        .tr{border-bottom:1px solid #0f0f20;transition:background 0.1s}
        .tr:hover{background:#0c0c1a}
        .mo{position:fixed;inset:0;background:rgba(4,4,12,0.93);display:flex;align-items:center;justify-content:center;z-index:100;backdrop-filter:blur(12px)}
        .mb{background:#0c0c1a;border:1px solid #1e1e32;border-radius:14px;padding:30px;width:92%;max-width:476px;box-shadow:0 40px 100px #00000090;max-height:90vh;overflow-y:auto}
        .tag{display:inline-block;background:#0e0e1e;border:1px solid #222238;border-radius:4px;padding:2px 7px;font-size:8px;color:#6868a0;margin:2px;letter-spacing:1px}
        .sh{background:none;border:none;color:#5a5a7a;cursor:pointer;font-family:'DM Mono',monospace;font-size:8px;letter-spacing:2px;text-transform:uppercase;padding:0;transition:color 0.15s;white-space:nowrap}
        .sh:hover,.sh.on{color:#9090b0}
        .bdg{display:inline-flex;align-items:center;padding:2px 8px;border-radius:5px;font-size:8px;letter-spacing:1.5px;font-weight:500}
        .ai-u{background:#111128;border-radius:10px 10px 2px 10px;padding:10px 14px;max-width:78%;font-size:11px;line-height:1.65;color:#c8c8e8}
        .ai-b{background:#0c0c1a;border:1px solid #181830;border-radius:10px 10px 10px 2px;padding:12px 14px;max-width:86%;font-size:11px;line-height:1.75;color:#9090b0;white-space:pre-wrap}
        .chip{background:#0c0c1a;border:1px solid #181830;border-radius:8px;padding:11px 14px;color:#6868a0;font-size:10px;cursor:pointer;text-align:left;transition:all 0.18s;width:100%;font-family:'DM Mono',monospace;line-height:1.4}
        .chip:hover{border-color:#252545;color:#9090b0;transform:translateY(-1px)}
        @keyframes pulse{0%,100%{opacity:0.15;transform:scale(0.7)}50%{opacity:1;transform:scale(1)}}
        @keyframes fi{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        .fi{animation:fi 0.25s ease forwards}
        .err{background:#ff4d6d12;border:1px solid #ff4d6d30;border-radius:6px;padding:8px 12px;font-size:10px;color:#ff4d6d;margin-bottom:14px}
      `}</style>

      {/* HEADER */}
      <header style={{ borderBottom:"1px solid #111122", padding:"0 24px", display:"flex", alignItems:"center", justifyContent:"space-between", height:52, position:"sticky", top:0, background:"#060610", zIndex:50 }}>
        <div style={{ display:"flex", alignItems:"center", gap:12 }}>
          <div>
            <div style={{ fontFamily:"'Syne',sans-serif", fontSize:16, fontWeight:800, letterSpacing:4, background:"linear-gradient(110deg,#fff 50%,#00e87a)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent", lineHeight:1.15 }}>TRADELOG</div>
            <div style={{ fontSize:7, color:"#3a3a58", letterSpacing:2, marginTop:1 }}>by thatinvestrader</div>
          </div>
          <div style={{ width:1, height:20, background:"#151528", margin:"0 8px" }} />
          <div style={{ display:"flex", gap:8, fontSize:9 }}>
            <span style={{ color: hasData ? "#6868a0" : "#2e2e48" }}>{trades.length} {trades.length === 1 ? "trade" : "trades"}</span>
            {hasData && <>
              <span style={{ color:"#2e2e48" }}>·</span>
              <span style={{ color: totalPnl > 0 ? "#00e87a90" : totalPnl < 0 ? "#ff4d6d90" : "#6868a0" }}>{fmt(totalPnl)}</span>
            </>}
          </div>
        </div>
        <nav style={{ display:"flex", alignItems:"stretch", height:"100%" }}>
          {([["dashboard","Dashboard"],["journal","Journal"],["analytics","Analytics"],["ai","AI Coach"]] as const).map(([v,label]) => (
            <button key={v} className={`nav-btn${view===v?" on":""}`} onClick={() => setView(v)}>{label}</button>
          ))}
        </nav>
      </header>

      <main style={{ padding:"24px 28px", maxWidth:1060, margin:"0 auto" }}>

        {/* DASHBOARD */}
        {view==="dashboard" && (
          <div className="fi">
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
              <div>
                <div style={{ ...lbl, marginBottom:6 }}>Total Realized P&L</div>
                <div style={{ fontFamily:"'Syne',sans-serif", fontSize: hasData ? 40 : 28, fontWeight:800, color: hasData ? (totalPnl >= 0 ? "#00e87a" : "#ff4d6d") : "#3a3a58", lineHeight:1, letterSpacing:-1 }}>
                  {hasData ? fmt(totalPnl) : "Ready to track"}
                </div>
                <div style={{ ...sublbl, marginTop:6 }}>{hasData ? `across ${trades.length} recorded trade${trades.length!==1?"s":""}` : "Log your first trade to get started"}</div>
              </div>
              <button className="btn btn-primary" style={{ fontSize:10, padding:"10px 20px" }} onClick={openAdd}>＋ Log Trade</button>
            </div>

            <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:10, marginBottom:16 }}>
              {statCards.map(s => (
                <div key={s.label} className="card" style={{ padding:"16px 18px" }}>
                  <div style={{ ...lbl, marginBottom:12 }}>{s.label}</div>
                  <div style={{ fontFamily:"'Syne',sans-serif", fontSize:20, fontWeight:700, color:s.color, letterSpacing:-0.5, marginBottom:5 }}>{s.val}</div>
                  <div style={sublbl}>{s.sub}</div>
                </div>
              ))}
            </div>

            <div className="card" style={{ padding:"16px 20px", marginBottom:14 }}>
              <div style={{ ...lbl, marginBottom: equityCurve.length > 1 ? 12 : 0 }}>Equity Curve</div>
              {equityCurve.length > 1 ? (
                <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ overflow:"visible" }}>
                  <defs>
                    <linearGradient id="eg" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={curveCol} stopOpacity="0.22"/>
                      <stop offset="100%" stopColor={curveCol} stopOpacity="0"/>
                    </linearGradient>
                    <filter id="glow"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
                  </defs>
                  {minEq < 0 && <line x1={16} y1={toY(0)} x2={W-16} y2={toY(0)} stroke="#1a1a30" strokeWidth="1" strokeDasharray="4,4"/>}
                  <path d={areaD} fill="url(#eg)"/>
                  <path d={pathD} fill="none" stroke={curveCol} strokeWidth="1.5" strokeLinejoin="round" filter="url(#glow)"/>
                  <circle cx={toX(equityCurve.length-1)} cy={toY(equityCurve[equityCurve.length-1])} r="3" fill={curveCol} filter="url(#glow)"/>
                </svg>
              ) : (
                <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", paddingTop:10 }}>
                  <div style={sublbl}>Chart appears after your first trade</div>
                  <button className="btn btn-ghost" style={{ fontSize:8 }} onClick={openAdd}>Log a trade →</button>
                </div>
              )}
            </div>

            <div className="card" style={{ padding:"16px 20px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom: hasData ? 14 : 0 }}>
                <div style={lbl}>Recent Trades</div>
                {hasData && <button className="btn btn-ghost" style={{ fontSize:8, padding:"4px 10px" }} onClick={() => setView("journal")}>View all →</button>}
              </div>
              {!hasData ? (
                <div style={{ display:"flex", flexDirection:"column", alignItems:"center", padding:"28px 20px", gap:12 }}>
                  <div style={{ width:48, height:48, borderRadius:"50%", background:"#0e0e1e", border:"1px solid #1e1e32", display:"flex", alignItems:"center", justifyContent:"center", fontSize:22 }}>📊</div>
                  <div style={{ textAlign:"center" }}>
                    <div style={{ fontSize:14, fontFamily:"'Syne',sans-serif", fontWeight:700, color:"#6868a0", marginBottom:6 }}>Your journal is empty</div>
                    <div style={{ ...sublbl, lineHeight:1.7, maxWidth:280 }}>Start logging trades to track P&L, win rate, and get AI coaching insights.</div>
                  </div>
                  <button className="btn btn-primary" onClick={openAdd} style={{ marginTop:4 }}>＋ Log your first trade</button>
                </div>
              ) : (
                [...trades].sort((a,b) => b.date.localeCompare(a.date)).slice(0,5).map(t => {
                  const pnl = calcPnl(t);
                  const pct = Math.abs(((t.exit_price-t.entry_price)/t.entry_price)*100).toFixed(2);
                  return (
                    <div key={t.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"11px 0", borderBottom:"1px solid #0f0f20" }}>
                      <div style={{ display:"flex", alignItems:"center", gap:11 }}>
                        <TickerIcon symbol={t.symbol} size={32}/>
                        <div>
                          <div style={{ display:"flex", alignItems:"center", gap:7, marginBottom:3 }}>
                            <span style={{ fontFamily:"'Syne',sans-serif", fontSize:14, fontWeight:700 }}>{t.symbol}</span>
                            <span className="bdg" style={{ background:t.side==="LONG"?"#00e87a0d":"#ff4d6d0d", border:`1px solid ${t.side==="LONG"?"#00e87a30":"#ff4d6d30"}`, color:t.side==="LONG"?"#00e87a":"#ff4d6d" }}>{t.side}</span>
                          </div>
                          <div style={{ fontSize:9, color:"#9090b0" }}>{t.date} · {t.quantity} units</div>
                        </div>
                      </div>
                      <div style={{ display:"flex", alignItems:"center", gap:9 }}>
                        <div style={{ textAlign:"right" }}>
                          <div style={{ fontFamily:"'Syne',sans-serif", fontSize:14, fontWeight:700, color:pnl>=0?"#00e87a":"#ff4d6d" }}>{fmt(pnl)}</div>
                          <div style={{ fontSize:9, color:pnl>=0?"#00e87a70":"#ff4d6d70" }}>{pnl>=0?"▲":"▼"} {pct}%</div>
                        </div>
                        <button className="btn btn-ghost" style={{ padding:"4px 10px", fontSize:8 }} onClick={() => openEdit(t)}>Edit</button>
                        <button className="btn btn-danger" style={{ padding:"4px 10px", fontSize:8 }} onClick={() => openDelete(t.id)}>✕</button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* JOURNAL */}
        {view==="journal" && (
          <div className="fi">
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
              <div style={{ display:"flex", gap:8 }}>
                <input className="inp" placeholder="Search ticker…" value={filter.search} onChange={e=>setFilter({...filter,search:e.target.value})} style={{ width:146 }}/>
                <select className="inp" value={filter.side} onChange={e=>setFilter({...filter,side:e.target.value})} style={{ width:128 }}>
                  <option value="ALL">All Sides</option><option value="LONG">Long</option><option value="SHORT">Short</option>
                </select>
                <select className="inp" value={filter.result} onChange={e=>setFilter({...filter,result:e.target.value})} style={{ width:132 }}>
                  <option value="ALL">All Results</option><option value="WIN">Winners ↑</option><option value="LOSS">Losers ↓</option>
                </select>
              </div>
              <button className="btn btn-primary" onClick={openAdd}>＋ Log Trade</button>
            </div>
            <div className="card" style={{ overflow:"hidden", marginBottom:16 }}>
              <table style={{ width:"100%", borderCollapse:"collapse" }}>
                <thead>
                  <tr style={{ background:"#09091a", borderBottom:"1px solid #121224" }}>
                    {([["date","Date"],["symbol","Asset"],["side","Side"],["entry_price","Entry"],["exit_price","Exit"],["quantity","Qty"],["pnl","P&L"]] as const).map(([col,label]) => (
                      <th key={col} style={{ padding:"10px 14px", textAlign:"left" }}>
                        <button className={`sh${sortCol===col?" on":""}`} onClick={() => handleSort(col)}>{label}{sortCol===col?(sortDir==="asc"?" ↑":" ↓"):""}</button>
                      </th>
                    ))}
                    <th style={{ padding:"10px 14px" }}><span style={{ fontSize:8, color:"#3a3a58", letterSpacing:2 }}>ACTIONS</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 && <tr><td colSpan={8}><div style={{ textAlign:"center", padding:"36px 20px", color:"#4a4a68", fontSize:10, letterSpacing:2 }}>{trades.length === 0 ? "NO TRADES YET" : "NO MATCHES"}</div></td></tr>}
                  {filtered.map(t => {
                    const pnl = calcPnl(t);
                    const pct = ((t.exit_price-t.entry_price)/t.entry_price*100*(t.side==="SHORT"?-1:1)).toFixed(2);
                    return (
                      <tr key={t.id} className="tr">
                        <td style={{ padding:"12px 14px", fontSize:10, color:"#9090b0" }}>{t.date}</td>
                        <td style={{ padding:"12px 14px" }}>
                          <div style={{ display:"flex", alignItems:"center", gap:9 }}>
                            <TickerIcon symbol={t.symbol} size={26}/>
                            <div>
                              <div style={{ fontFamily:"'Syne',sans-serif", fontSize:13, fontWeight:700 }}>{t.symbol}</div>
                              {t.tags?.length > 0 && <div style={{ marginTop:2 }}>{t.tags.slice(0,2).map(g => <span key={g} className="tag">#{g}</span>)}</div>}
                            </div>
                          </div>
                        </td>
                        <td style={{ padding:"12px 14px" }}><span className="bdg" style={{ background:t.side==="LONG"?"#00e87a0d":"#ff4d6d0d", border:`1px solid ${t.side==="LONG"?"#00e87a30":"#ff4d6d30"}`, color:t.side==="LONG"?"#00e87a":"#ff4d6d" }}>{t.side}</span></td>
                        <td style={{ padding:"12px 14px", fontSize:11, color:"#9090b0" }}>${t.entry_price.toFixed(2)}</td>
                        <td style={{ padding:"12px 14px", fontSize:11, color:"#9090b0" }}>${t.exit_price.toFixed(2)}</td>
                        <td style={{ padding:"12px 14px", fontSize:11, color:"#9090b0" }}>{t.quantity}</td>
                        <td style={{ padding:"12px 14px" }}>
                          <div style={{ fontFamily:"'Syne',sans-serif", fontSize:14, fontWeight:700, color:pnl>=0?"#00e87a":"#ff4d6d" }}>{fmt(pnl)}</div>
                          <div style={{ fontSize:9, color:pnl>=0?"#00e87a70":"#ff4d6d70" }}>{pnl>=0?"+":""}{pct}%</div>
                        </td>
                        <td style={{ padding:"12px 14px" }}>
                          <div style={{ display:"flex", gap:5 }}>
                            <button className="btn btn-ghost" style={{ padding:"4px 10px", fontSize:8 }} onClick={() => openEdit(t)}>Edit</button>
                            <button className="btn btn-danger" style={{ padding:"4px 10px", fontSize:8 }} onClick={() => openDelete(t.id)}>✕</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {filtered.some(t=>t.notes) && (
              <div>
                <div style={{ ...lbl, marginBottom:10 }}>Trade Notes</div>
                <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))", gap:10 }}>
                  {filtered.filter(t=>t.notes).map(t => {
                    const pnl = calcPnl(t);
                    return (
                      <div key={t.id} className="card" style={{ padding:"14px 16px" }}>
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8 }}>
                          <div style={{ display:"flex", alignItems:"center", gap:7 }}>
                            <TickerIcon symbol={t.symbol} size={20}/>
                            <span style={{ fontFamily:"'Syne',sans-serif", fontSize:12, fontWeight:700 }}>{t.symbol}</span>
                          </div>
                          <span style={{ fontFamily:"'Syne',sans-serif", fontSize:11, fontWeight:700, color:pnl>=0?"#00e87a":"#ff4d6d" }}>{fmt(pnl)}</span>
                        </div>
                        <div style={{ fontSize:10, color:"#9090b0", lineHeight:1.65 }}>{t.notes}</div>
                        {t.tags?.length > 0 && <div style={{ marginTop:8 }}>{t.tags.map(g => <span key={g} className="tag">#{g}</span>)}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ANALYTICS */}
        {view==="analytics" && (
          <div className="fi">
            {!hasData ? (
              <div className="card" style={{ padding:"52px 20px", textAlign:"center" }}>
                <div style={{ fontSize:28, marginBottom:12 }}>📈</div>
                <div style={{ fontSize:14, fontFamily:"'Syne',sans-serif", fontWeight:700, color:"#6868a0", marginBottom:8 }}>No data to analyze yet</div>
                <div style={{ ...sublbl, marginBottom:18, lineHeight:1.7 }}>Analytics unlock once you've logged some trades.</div>
                <button className="btn btn-primary" onClick={() => { setView("journal"); openAdd(); }}>Log your first trade</button>
              </div>
            ) : (
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14 }}>
                <div className="card" style={{ padding:"18px 20px" }}>
                  <div style={{ ...lbl, marginBottom:14 }}>Performance by Asset</div>
                  {Object.entries(trades.reduce((a,t) => { if(!a[t.symbol])a[t.symbol]={pnl:0,n:0,w:0}; a[t.symbol].pnl+=calcPnl(t); a[t.symbol].n++; if(calcPnl(t)>0)a[t.symbol].w++; return a; }, {} as Record<string,{pnl:number,n:number,w:number}>)).sort((a,b)=>b[1].pnl-a[1].pnl).map(([sym,d]) => (
                    <div key={sym} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"9px 0", borderBottom:"1px solid #0f0f20" }}>
                      <div style={{ display:"flex", alignItems:"center", gap:9 }}>
                        <TickerIcon symbol={sym} size={24}/>
                        <div>
                          <div style={{ fontFamily:"'Syne',sans-serif", fontSize:13, fontWeight:700 }}>{sym}</div>
                          <div style={{ fontSize:9, color:"#9090b0" }}>{d.n} trade{d.n!==1?"s":""} · {((d.w/d.n)*100).toFixed(0)}% WR</div>
                        </div>
                      </div>
                      <span style={{ fontFamily:"'Syne',sans-serif", fontSize:13, fontWeight:700, color:d.pnl>=0?"#00e87a":"#ff4d6d" }}>{fmt(d.pnl)}</span>
                    </div>
                  ))}
                </div>
                <div className="card" style={{ padding:"18px 20px" }}>
                  <div style={{ ...lbl, marginBottom:14 }}>Long vs Short</div>
                  {(["LONG","SHORT"] as const).map(side => {
                    const st = trades.filter(t=>t.side===side);
                    const sp = st.reduce((a,t)=>a+calcPnl(t),0);
                    const wr = st.length ? (st.filter(t=>calcPnl(t)>0).length/st.length)*100 : 0;
                    const col = side==="LONG" ? "#00e87a" : "#ff4d6d";
                    return (
                      <div key={side} style={{ marginBottom:22 }}>
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:7 }}>
                          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                            <span style={{ fontSize:9, letterSpacing:2, color:col, textTransform:"uppercase", fontWeight:600 }}>{side}</span>
                            <span style={{ fontSize:9, color:"#9090b0" }}>{st.length} trade{st.length!==1?"s":""}</span>
                          </div>
                          <span style={{ fontFamily:"'Syne',sans-serif", fontSize:16, fontWeight:700, color:sp>=0?"#00e87a":"#ff4d6d" }}>{fmt(sp)}</span>
                        </div>
                        <div style={{ height:3, background:"#101020", borderRadius:3 }}><div style={{ height:"100%", width:`${wr}%`, background:col, borderRadius:3, opacity:0.8 }}/></div>
                        <div style={{ fontSize:9, color:"#9090b0", marginTop:5 }}>{wr.toFixed(0)}% win rate</div>
                      </div>
                    );
                  })}
                </div>
                <div className="card" style={{ padding:"18px 20px" }}>
                  <div style={{ ...lbl, marginBottom:12 }}>Best Trades</div>
                  {[...trades].sort((a,b)=>calcPnl(b)-calcPnl(a)).slice(0,4).map((t,i) => (
                    <div key={t.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"8px 0", borderBottom:"1px solid #0f0f20" }}>
                      <div style={{ display:"flex", alignItems:"center", gap:9 }}>
                        <span style={{ fontSize:9, color:"#4a4a68", width:16 }}>#{i+1}</span>
                        <TickerIcon symbol={t.symbol} size={22}/>
                        <div><div style={{ fontFamily:"'Syne',sans-serif", fontSize:12, fontWeight:700 }}>{t.symbol}</div><div style={{ fontSize:9, color:"#9090b0" }}>{t.date}</div></div>
                      </div>
                      <span style={{ color:"#00e87a", fontFamily:"'Syne',sans-serif", fontSize:13, fontWeight:700 }}>{fmt(calcPnl(t))}</span>
                    </div>
                  ))}
                  <div style={{ ...lbl, margin:"14px 0 10px" }}>Worst Trades</div>
                  {[...trades].sort((a,b)=>calcPnl(a)-calcPnl(b)).slice(0,4).map((t,i) => (
                    <div key={t.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"8px 0", borderBottom:"1px solid #0f0f20" }}>
                      <div style={{ display:"flex", alignItems:"center", gap:9 }}>
                        <span style={{ fontSize:9, color:"#4a4a68", width:16 }}>#{i+1}</span>
                        <TickerIcon symbol={t.symbol} size={22}/>
                        <div><div style={{ fontFamily:"'Syne',sans-serif", fontSize:12, fontWeight:700 }}>{t.symbol}</div><div style={{ fontSize:9, color:"#9090b0" }}>{t.date}</div></div>
                      </div>
                      <span style={{ color:"#ff4d6d", fontFamily:"'Syne',sans-serif", fontSize:13, fontWeight:700 }}>{fmt(calcPnl(t))}</span>
                    </div>
                  ))}
                </div>
                <div className="card" style={{ padding:"18px 20px" }}>
                  <div style={{ ...lbl, marginBottom:14 }}>Monthly Breakdown</div>
                  {(() => {
                    const m = trades.reduce((a,t) => { const k=t.date.slice(0,7); a[k]=(a[k]||0)+calcPnl(t); return a; }, {} as Record<string,number>);
                    const mx = Math.max(...Object.values(m).map(Math.abs), 1);
                    return Object.entries(m).sort().reverse().map(([month,pnl]) => (
                      <div key={month} style={{ marginBottom:13 }}>
                        <div style={{ display:"flex", justifyContent:"space-between", marginBottom:5 }}>
                          <span style={{ fontSize:10, color:"#9090b0" }}>{month}</span>
                          <span style={{ fontFamily:"'Syne',sans-serif", fontSize:12, fontWeight:700, color:pnl>=0?"#00e87a":"#ff4d6d" }}>{fmt(pnl)}</span>
                        </div>
                        <div style={{ height:3, background:"#101020", borderRadius:3 }}><div style={{ height:"100%", width:`${(Math.abs(pnl)/mx)*100}%`, background:pnl>=0?"#00e87a":"#ff4d6d", borderRadius:3, opacity:0.75 }}/></div>
                      </div>
                    ));
                  })()}
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI COACH */}
        {view==="ai" && (
          <div className="fi" style={{ maxWidth:700, margin:"0 auto" }}>
            <div className="card" style={{ padding:"14px 18px", marginBottom:12, display:"flex", alignItems:"center", gap:12 }}>
              <div style={{ width:36, height:36, borderRadius:"50%", background:"linear-gradient(135deg,#00e87a,#00aaff)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, flexShrink:0 }}>⚡</div>
              <div>
                <div style={{ fontSize:9, color:"#00e87a", letterSpacing:2, textTransform:"uppercase", marginBottom:4 }}>AI Trading Coach</div>
                <div style={{ fontSize:10, color:"#9090b0", lineHeight:1.6 }}>Powered by Claude · Personalized coaching on patterns, psychology & risk.</div>
              </div>
            </div>
            {aiChat.length === 0 && (
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginBottom:12 }}>
                {["What patterns do you see in my losing trades?","How can I improve my win rate?","Analyze my risk management style","What's my biggest trading weakness?"].map(q => (
                  <button key={q} className="chip" onClick={() => setAiInput(q)}>{q}</button>
                ))}
              </div>
            )}
            <div className="card" style={{ padding:14, minHeight:280, maxHeight:440, overflowY:"auto", display:"flex", flexDirection:"column", gap:12, marginBottom:10 }}>
              {aiChat.length === 0 && <div style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", color:"#4a4a68", fontSize:10, letterSpacing:1 }}>Pick a prompt above or type your question ↓</div>}
              {aiChat.map((msg,i) => (
                <div key={i} style={{ display:"flex", justifyContent:msg.role==="user"?"flex-end":"flex-start", gap:8, alignItems:"flex-end" }}>
                  {msg.role==="assistant" && <div style={{ width:22, height:22, borderRadius:"50%", background:"linear-gradient(135deg,#00e87a,#00aaff)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:10, flexShrink:0 }}>⚡</div>}
                  <div className={msg.role==="user"?"ai-u":"ai-b"}>{msg.content}</div>
                </div>
              ))}
              {aiLoading && (
                <div style={{ display:"flex", gap:8, alignItems:"flex-end" }}>
                  <div style={{ width:22, height:22, borderRadius:"50%", background:"linear-gradient(135deg,#00e87a,#00aaff)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:10 }}>⚡</div>
                  <div style={{ background:"#0c0c1a", border:"1px solid #181830", borderRadius:"10px 10px 10px 2px", padding:"10px 14px", display:"flex", gap:5 }}>
                    {[0,1,2].map(i => <div key={i} style={{ width:5, height:5, borderRadius:"50%", background:"#00e87a", animation:`pulse 1.1s ${i*0.22}s infinite` }}/>)}
                  </div>
                </div>
              )}
              <div ref={chatEndRef}/>
            </div>
            <div style={{ display:"flex", gap:9 }}>
              <input className="inp" value={aiInput} onChange={e=>setAiInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&!e.shiftKey&&sendAiMsg()} placeholder="Ask your AI coach anything…" style={{ flex:1 }}/>
              <button className="btn btn-primary" onClick={sendAiMsg} disabled={aiLoading||!aiInput.trim()}>Send →</button>
            </div>
          </div>
        )}
      </main>

      {/* ADD / EDIT MODAL */}
      {(modal==="add"||modal==="edit") && (
        <div className="mo" onClick={() => setModal(null)}>
          <div className="mb fi" onClick={e=>e.stopPropagation()}>
            <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:22 }}>
              {form.symbol && <TickerIcon symbol={form.symbol} size={38}/>}
              <div>
                <div style={{ fontFamily:"'Syne',sans-serif", fontSize:18, fontWeight:800, color:"#00e87a" }}>{modal==="add" ? "Log New Trade" : `Edit ${form.symbol||"Trade"}`}</div>
                <div style={{ fontSize:9, color:"#9090b0", marginTop:3 }}>{modal==="add" ? "Record a completed position" : "Update trade details"}</div>
              </div>
            </div>
            {error && <div className="err">{error}</div>}
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:11, marginBottom:11 }}>
              <div>
                <div style={{ fontSize:8, color:"#9090b0", letterSpacing:2, marginBottom:5, textTransform:"uppercase" }}>Ticker</div>
                <input className="inp" value={form.symbol} onChange={e=>setForm({...form,symbol:e.target.value.toUpperCase()})} placeholder="BTC, AAPL, SPY…"/>
              </div>
              <div>
                <div style={{ fontSize:8, color:"#9090b0", letterSpacing:2, marginBottom:5, textTransform:"uppercase" }}>Direction</div>
                <select className="inp" value={form.side} onChange={e=>setForm({...form,side:e.target.value as "LONG"|"SHORT"})}>
                  <option value="LONG">↑ Long</option><option value="SHORT">↓ Short</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize:8, color:"#9090b0", letterSpacing:2, marginBottom:5, textTransform:"uppercase" }}>Entry Price</div>
                <input className="inp" type="number" value={form.entry_price} onChange={e=>setForm({...form,entry_price:e.target.value})} placeholder="0.00" step="0.01"/>
              </div>
              <div>
                <div style={{ fontSize:8, color:"#9090b0", letterSpacing:2, marginBottom:5, textTransform:"uppercase" }}>Exit Price</div>
                <input className="inp" type="number" value={form.exit_price} onChange={e=>setForm({...form,exit_price:e.target.value})} placeholder="0.00" step="0.01"/>
              </div>
              <div>
                <div style={{ fontSize:8, color:"#9090b0", letterSpacing:2, marginBottom:5, textTransform:"uppercase" }}>Quantity</div>
                <input className="inp" type="number" value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})} placeholder="0"/>
              </div>
              <div>
                <div style={{ fontSize:8, color:"#9090b0", letterSpacing:2, marginBottom:5, textTransform:"uppercase" }}>Date</div>
                <input className="inp" type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/>
              </div>
            </div>
            <div style={{ marginBottom:11 }}>
              <div style={{ fontSize:8, color:"#9090b0", letterSpacing:2, marginBottom:5, textTransform:"uppercase" }}>Tags</div>
              <input className="inp" value={form.tags} onChange={e=>setForm({...form,tags:e.target.value})} placeholder="breakout, momentum, reversal…"/>
            </div>
            <div style={{ marginBottom:18 }}>
              <div style={{ fontSize:8, color:"#9090b0", letterSpacing:2, marginBottom:5, textTransform:"uppercase" }}>Notes</div>
              <textarea className="inp" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="Setup rationale, what worked, lessons learned…"/>
            </div>
            {form.entry_price && form.exit_price && form.quantity && (
              <div style={{ marginBottom:18, padding:"11px 14px", background:"#06060e", borderRadius:8, display:"flex", justifyContent:"space-between", alignItems:"center", border:"1px solid #161626" }}>
                <span style={{ fontSize:8, color:"#9090b0", letterSpacing:2, textTransform:"uppercase" }}>Estimated P&L</span>
                <span style={{ fontFamily:"'Syne',sans-serif", fontSize:20, fontWeight:800, color:(form.side==="LONG"?1:-1)*(+form.exit_price - +form.entry_price)>=0?"#00e87a":"#ff4d6d" }}>
                  {fmt((form.side==="SHORT"?-1:1)*(+form.exit_price - +form.entry_price)*+form.quantity)}
                </span>
              </div>
            )}
            <div style={{ display:"flex", justifyContent:"flex-end", gap:9 }}>
              <button className="btn btn-ghost" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveTrade} disabled={saving||!form.symbol||!form.entry_price||!form.exit_price||!form.quantity}>{saving ? "Saving…" : "Save Trade"}</button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE MODAL */}
      {modal==="delete" && (
        <div className="mo" onClick={() => setModal(null)}>
          <div className="mb fi" onClick={e=>e.stopPropagation()} style={{ maxWidth:340, textAlign:"center" }}>
            <div style={{ width:44, height:44, borderRadius:"50%", background:"#ff4d6d12", border:"1px solid #ff4d6d30", display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, margin:"0 auto 14px", color:"#ff4d6d" }}>✕</div>
            <div style={{ fontFamily:"'Syne',sans-serif", fontSize:17, fontWeight:800, color:"#ff4d6d", marginBottom:7 }}>Delete Trade</div>
            <div style={{ fontSize:10, color:"#9090b0", marginBottom:24, lineHeight:1.65 }}>This will permanently remove the trade from your journal. This cannot be undone.</div>
            <div style={{ display:"flex", gap:9 }}>
              <button className="btn btn-ghost" style={{ flex:1 }} onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-danger" style={{ flex:1, borderColor:"#ff4d6d44", color:"#ff4d6d" }} onClick={confirmDelete} disabled={saving}>{saving ? "Deleting…" : "Delete"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
