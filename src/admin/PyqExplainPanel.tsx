// PYQ explanations: the explanation queue lives in agentcyto (the box). "Queue" seeds it with
// explained-less questions from this server; an external model solves them through the agentcyto MCP
// tools; "Merge into content" writes the agreed explanations back onto the questions and acks them.
import React from "react";
import { ArrowDownToLine, ArrowUpFromLine, Loader2, RefreshCw } from "lucide-react";
import { Button } from "../components/Button";
import { adminFetch } from "./adminAuth";

type Counts = { pending: number; claimed: number; agree: number; flagged: number; merged: number; total: number };
type Status = { ok: boolean; queue: Counts };
type ActionResult = { queue?: Counts; queued?: number; sent?: number; merged?: number; applied?: number; not_found_or_official?: number; error?: string };

const EXAMS: [string, string][] = [["", "all exams"], ["GATE_PH", "GATE Physics"], ["CSIR_NET_PS", "CSIR NET"],
  ["TIFR_GS", "TIFR GS"], ["JEST_PH", "JEST"], ["JAM_PH", "IIT JAM"], ["BARC_OCES", "BARC"],
  ["JEE_MAIN", "JEE Main"], ["JEE_ADV", "JEE Advanced"], ["NEET_UG", "NEET UG"], ["CUET_UG", "CUET UG"],
  ["CBSE_12", "CBSE 12"], ["CBSE_10", "CBSE 10"]];

const select = "rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm";
const small = "!px-3 !py-1.5 text-sm";

async function detail(r: Response) {
  const j = await r.json().catch(() => ({}));
  return typeof j.detail === "string" ? j.detail : `HTTP ${r.status}`;
}

function Counts({ c }: { c: Counts }) {
  const rows: [string, number, string][] = [
    ["pending", c.pending, "bg-slate-500/15 text-slate-600 dark:text-slate-300"],
    ["claimed", c.claimed, "bg-sky-500/15 text-sky-600 dark:text-sky-400"],
    ["agree", c.agree, "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"],
    ["flagged", c.flagged, "bg-amber-500/15 text-amber-600 dark:text-amber-400"],
    ["merged", c.merged, "bg-teal-500/15 text-teal-600 dark:text-teal-400"],
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {rows.map(([k, n, cls]) => (
        <span key={k} className={`px-3 py-1 rounded-full text-sm ${cls}`}>{k}: <b>{n}</b></span>
      ))}
      <span className="px-3 py-1 rounded-full text-sm bg-slate-500/10 text-slate-500">total: <b>{c.total}</b></span>
    </div>
  );
}

export function PyqExplainPanel() {
  const [status, setStatus] = React.useState<Counts | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [exam, setExam] = React.useState("");
  const [limit, setLimit] = React.useState(200);
  const [force, setForce] = React.useState(false);

  const load = React.useCallback(async () => {
    setError(null);
    const r = await adminFetch("/api/pyq-explain/status");
    if (!r.ok) { setError(await detail(r)); return; }
    setStatus(((await r.json()) as Status).queue);
  }, []);

  React.useEffect(() => { load(); }, [load]);

  const run = async (kind: "queue" | "merge") => {
    setBusy(kind); setMsg(""); setError(null);
    const r = kind === "queue"
      ? await adminFetch("/api/pyq-explain/queue", { method: "POST", body: JSON.stringify({ exam: exam || null, limit, force }) })
      : await adminFetch("/api/pyq-explain/merge", { method: "POST" });
    setBusy("");
    if (!r.ok) { setError(await detail(r)); return; }
    const j = (await r.json()) as ActionResult;
    if (j.queue) setStatus(j.queue);
    setMsg(kind === "queue"
      ? `Queued ${j.queued ?? 0} of ${j.sent ?? 0} sent questions.`
      : `Merged ${j.merged ?? 0} explanations into the content (${j.applied ?? 0} applied, ${j.not_found_or_official ?? 0} skipped: missing or official).`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" className={small} onClick={load} disabled={!!busy}><RefreshCw size={14} /> Refresh</Button>
        {status && <Counts c={status} />}
      </div>
      {error && <div className="text-sm text-red-500">{error}</div>}

      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="text-sm text-slate-500">
          Queue questions that have an answer key but no explanation or hints yet. The external model works them
          through the agentcyto MCP tools (<code>pyq_claim_batch</code> → <code>pyq_validate_batch</code> →{" "}
          <code>pyq_submit_batch</code>); Merge writes the agreed ones back and marks them done.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={exam} onChange={e => setExam(e.target.value)} className={select}>
            {EXAMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <label className="text-sm text-slate-500">limit
            <input type="number" min={1} max={2000} value={limit} onChange={e => setLimit(Number(e.target.value) || 1)}
              className={`${select} ml-1 !w-24`} />
          </label>
          <label className="text-sm text-slate-500 flex items-center gap-1">
            <input type="checkbox" checked={force} onChange={e => setForce(e.target.checked)} />
            include explained
          </label>
          <div className="flex-1" />
          <Button className={small} disabled={!!busy} onClick={() => run("queue")}>
            {busy === "queue" ? <Loader2 size={14} className="animate-spin" /> : <ArrowUpFromLine size={14} />} Queue
          </Button>
          <Button className={small} disabled={!!busy} onClick={() => run("merge")}>
            {busy === "merge" ? <Loader2 size={14} className="animate-spin" /> : <ArrowDownToLine size={14} />} Merge into content
          </Button>
        </div>
        {msg && <div className="text-sm text-teal-600 dark:text-teal-400">{msg}</div>}
      </div>
    </div>
  );
}
