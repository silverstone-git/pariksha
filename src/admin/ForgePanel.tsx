// Forge: verified question generation. Queue a job (topic + exam), the GitHub Actions worker writes problem
// programs, checks them in a sandboxed harness and has a second model solve them blind; every result lands
// here for review. Approving creates a `verified` question in the bank (nothing reaches students before that).
import React from "react";
import { Check, X, Pencil, Loader2, RefreshCw, Hammer, ExternalLink, AlertTriangle } from "lucide-react";
import { Button } from "../components/Button";
import { Latex } from "../components/Latex";
import { adminFetch } from "./adminAuth";
import { QuestionForm, toDraft, toPayload, type QDraft } from "./QuestionForm";
import { TranslateButton } from "./TranslatePanel";
import { issuesConfirm, questionLatexIssues } from "../latexCheck";

type Opt = { label: number; value: string; misconception_id?: string; feedback?: string };
type Draft = Omit<QDraft, "options"> & { hints?: string[] | null; concepts?: string[] | null; options: Opt[] | null };
type Prog = {
  id: string; status: string; slug: string; exam: string; qtype: string; job_id?: string; blind_status?: string | null;
  draft: Draft; review_note?: string | null; created_at: string;
  provenance: { writer?: string; writer_alias?: string; writer_group?: string; writer_fallback?: boolean; solver?: string; blind?: { status?: string; answer?: unknown; working?: string; reason?: string };
    attempts?: { n: number; writer?: string; stage?: string; error?: string }[]; problems?: string[]; target?: { brief?: string } };
};
type Job = {
  id: string; status: string; topic: string; exam: string; count: number; types: string[]; programs: number;
  created_at: string; run_url?: string | null; error?: string | null;
  summary?: { accepted?: number; planned?: number; writers?: Record<string, number>; writer_fallbacks?: Record<string, number>; blocked_writers?: Record<string, string>; outcomes?: Record<string, number> } | null;
};

const EXAMS = ["GATE_PH", "JAM_PH", "CSIR_NET_PS", "TIFR_GS", "JEST_PH", "BARC_OCES"];
const input = "rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm";
const small = "!px-3 !py-1.5 text-sm";
const letter = (l: number) => String.fromCharCode(64 + l);

async function detail(r: Response) {
  const j = await r.json().catch(() => ({}));
  return typeof j.detail === "string" ? j.detail : `HTTP ${r.status}`;
}

function NewJob({ topics, group, onQueued }: { topics: string[]; group: string; onQueued: () => void }) {
  const [topic, setTopic] = React.useState(topics[0] || "");
  const [exam, setExam] = React.useState("GATE_PH");
  const [count, setCount] = React.useState(5);
  const [types, setTypes] = React.useState<string[]>(["MCQ", "MSQ", "NAT"]);
  const [difficulty, setDifficulty] = React.useState("medium");
  const [brief, setBrief] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true); setMsg("");
    const r = await adminFetch("/api/forge/jobs", { method: "POST",
      body: JSON.stringify({ topic, group, exam, count, types, difficulty, brief: brief || undefined }) });
    setBusy(false);
    if (!r.ok) { setMsg(await detail(r)); return; }
    const j = await r.json();
    setMsg(j.dispatched ? "Queued, and the worker has been started." :
      "Queued. The worker isn't auto-started on this server: run  gh workflow run forge-generate.yml -f env=staging|prod");
    onQueued();
  };
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
      <div className="font-semibold flex items-center gap-2"><Hammer size={16} /> New verified-generation job</div>
      <div className="flex flex-wrap gap-2">
        <input list="forge-topics" value={topic} onChange={e => setTopic(e.target.value)} placeholder="Topic" className={`${input} flex-1 min-w-[14rem]`} />
        <datalist id="forge-topics">{topics.map(t => <option key={t} value={t} />)}</datalist>
        <select value={exam} onChange={e => setExam(e.target.value)} className={input}>{EXAMS.map(x => <option key={x}>{x}</option>)}</select>
        <input type="number" min={1} max={30} value={count} onChange={e => setCount(+e.target.value)} className={`${input} w-20`} title="questions" />
        <select value={difficulty} onChange={e => setDifficulty(e.target.value)} className={input}>{["easy", "medium", "hard"].map(x => <option key={x}>{x}</option>)}</select>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {["MCQ", "MSQ", "NAT"].map(t => (
          <label key={t} className="flex items-center gap-1">
            <input type="checkbox" checked={types.includes(t)} onChange={e => setTypes(s => e.target.checked ? [...s, t] : s.filter(x => x !== t))} /> {t}
          </label>
        ))}
        <span className="text-xs text-slate-500">NET, TIFR, JEST and BARC are single-correct MCQ only; other types are dropped.</span>
      </div>
      <input value={brief} onChange={e => setBrief(e.target.value)} placeholder="Optional note to the planner (sub-topics to cover, style…)" className={`${input} w-full`} />
      <div className="flex items-center gap-3">
        <Button className={small} disabled={busy || !topic.trim() || !types.length} onClick={submit}>{busy ? <Loader2 className="animate-spin" size={14} /> : null} Queue job</Button>
        {msg && <span className="text-sm text-slate-600 dark:text-slate-400 font-mono break-all">{msg}</span>}
      </div>
    </div>
  );
}

function Jobs({ jobs }: { jobs: Job[] }) {
  if (!jobs.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-sm">
      {jobs.slice(0, 8).map(j => (
        <div key={j.id} className="p-3 flex flex-wrap gap-x-4 gap-y-1 items-center">
          <span className={`text-xs px-2 py-0.5 rounded-full ${j.status === "done" ? "bg-emerald-500/15 text-emerald-600" : j.status === "failed" ? "bg-red-500/15 text-red-500" : "bg-amber-500/15 text-amber-600"}`}>{j.status}</span>
          <span className="font-medium">{j.topic}</span>
          <span className="text-slate-500">{j.exam} · {j.programs} generated · {j.count} requested</span>
          {j.summary?.writers && <span className="text-xs text-slate-500" title="Model that wrote the accepted programs. Jobs before Dec 2026 recorded the gateway alias that was asked for, not the model that answered.">written by {Object.entries(j.summary.writers).map(([k, v]) => `${k}×${v}`).join(", ")}</span>}
          {j.summary?.writer_fallbacks && Object.keys(j.summary.writer_fallbacks).length > 0 &&
            <span className="text-xs text-amber-600" title="The gateway served these from another model than the one asked for">gateway fallback {Object.entries(j.summary.writer_fallbacks).map(([k, v]) => `${k}×${v}`).join(", ")}</span>}
          {j.summary?.blocked_writers && Object.keys(j.summary.blocked_writers).length > 0 &&
            <span className="text-xs text-amber-600" title={JSON.stringify(j.summary.blocked_writers)}>fell back from {Object.keys(j.summary.blocked_writers).join(", ")}</span>}
          {j.error && <span className="text-xs text-red-500">{j.error.slice(0, 120)}</span>}
          <span className="flex-1" />
          {j.run_url && <a href={j.run_url} target="_blank" rel="noreferrer" className="text-xs text-teal-600 flex items-center gap-1">run <ExternalLink size={12} /></a>}
          <span className="text-xs text-slate-400">{new Date(j.created_at + "Z").toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}

function ProgramCard({ p, onChanged }: { p: Prog; onChanged: () => void }) {
  const [editing, setEditing] = React.useState(false);
  const [note, setNote] = React.useState(p.review_note || "");
  const [busy, setBusy] = React.useState("");
  const [err, setErr] = React.useState("");
  const [showTrace, setShowTrace] = React.useState(false);
  const d = p.draft;
  const correct = new Set(d.type === "MSQ" ? d.answer_labels || [] : d.answer_label ? [d.answer_label] : []);
  const latex = React.useMemo(
    () => questionLatexIssues({ question: d.question, options: d.options, explanation: d.explanation, hints: d.hints }),
    [d.question, d.options, d.explanation, d.hints],
  );
  const act = async (what: "approve" | "reject") => {
    if (what === "approve" && latex.length > 0 && !confirm(issuesConfirm("Approve anyway?", latex))) return;
    setBusy(what); setErr("");
    const r = await adminFetch(`/api/forge/programs/${p.id}/${what}`, { method: "POST", body: JSON.stringify({ note: note || null }) });
    setBusy("");
    if (!r.ok) { setErr(await detail(r)); return; }
    onChanged();
  };
  const save = async (q: QDraft) => {
    const r = await adminFetch(`/api/forge/programs/${p.id}`, { method: "PUT", body: JSON.stringify({ draft: toPayload(q), note: note || null }) });
    if (!r.ok) return await detail(r);
    setEditing(false);
    onChanged();
  };
  if (editing) return <div className="rounded-xl border border-teal-500/40 p-3"><QuestionForm initial={toDraft(d as unknown as QDraft)} onSave={save} onCancel={() => setEditing(false)} saveLabel="Save draft" /></div>;
  const blind = p.provenance?.blind;
  return (
    <div className={`rounded-xl border p-4 text-sm space-y-2 ${p.status === "needs_review" ? "border-amber-500/50" : "border-slate-200 dark:border-slate-800"}`}>
      <div className="flex flex-wrap gap-2 text-xs text-slate-500 items-center">
        <span className="font-mono">{p.slug}</span><span>· {p.exam} · {d.type} · {d.difficulty}</span>
        <span title={p.provenance?.writer_alias ? `asked for ${p.provenance.writer_alias}` : undefined}>· written by {p.provenance?.writer || "?"}
          {p.provenance?.writer_fallback && <span className="text-amber-600"> (gateway fallback from {p.provenance.writer_alias})</span>}</span>
        <span className={blind?.status === "agree" ? "text-emerald-600" : "text-amber-600"}>· blind solve ({p.provenance?.solver}): {blind?.status || "none"}</span>
        {p.status === "needs_review" && <span className="flex items-center gap-1 text-amber-600"><AlertTriangle size={12} /> needs review</span>}
        {p.status !== "pending" && p.status !== "needs_review" && <span className="font-semibold">{p.status}</span>}
      </div>
      {(p.provenance?.problems || []).map((x, i) => <div key={i} className="text-xs text-red-500">{x}</div>)}
      {latex.length > 0 && (
        <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400 space-y-1" data-testid="latex-issues">
          <div className="font-semibold flex items-center gap-1"><AlertTriangle size={12} /> {latex.length} LaTeX issue{latex.length > 1 ? "s" : ""}</div>
          {latex.map((x, i) => <div key={i} className="break-words">{x}</div>)}
        </div>
      )}
      <Latex>{d.question}</Latex>
      {d.options?.length ? (
        <div className="space-y-1">
          {d.options.map(o => (
            <div key={o.label} className={`rounded-lg px-2 py-1 ${correct.has(o.label) ? "bg-emerald-500/10" : ""}`}>
              <div className="flex gap-2"><span className="font-semibold">{letter(o.label)}.</span><Latex>{o.value}</Latex>{correct.has(o.label) && <Check size={14} className="text-emerald-600 shrink-0" />}</div>
              {(o.misconception_id || o.feedback) && <div className="ml-5 text-xs text-slate-500">{o.misconception_id && <span className="font-mono mr-2">{o.misconception_id}</span>}{o.feedback && <Latex>{o.feedback}</Latex>}</div>}
            </div>
          ))}
        </div>
      ) : (
        <div className="text-emerald-700 dark:text-emerald-400">Answer: {d.answer_value ?? ""} {d.answer_range ? `(accept ${d.answer_range.min} – ${d.answer_range.max})` : ""}</div>
      )}
      {blind?.status && blind.status !== "agree" && <div className="text-xs text-amber-600">Blind solver answered {JSON.stringify(blind.answer ?? blind.reason ?? null)}</div>}
      {d.hints?.length ? <details><summary className="cursor-pointer text-slate-500">Hints ({d.hints.length})</summary><ol className="list-decimal ml-5">{d.hints.map((h, i) => <li key={i}><Latex>{h}</Latex></li>)}</ol></details> : null}
      <details><summary className="cursor-pointer text-slate-500">Solution</summary><Latex>{d.explanation}</Latex></details>
      <button className="text-xs text-slate-500 underline" onClick={() => setShowTrace(s => !s)}>{showTrace ? "hide" : "show"} generation trace</button>
      {showTrace && (
        <div className="text-xs font-mono bg-slate-100 dark:bg-slate-900 rounded p-2 space-y-1">
          {p.provenance?.target?.brief && <div>target: {p.provenance.target.brief}</div>}
          {(p.provenance?.attempts || []).map(a => <div key={a.n}>#{a.n} {a.writer} → {a.stage}{a.error ? `: ${a.error.slice(0, 200)}` : ""}</div>)}
          {blind?.working && <div className="whitespace-pre-wrap">solver: {blind.working.slice(0, 1200)}</div>}
        </div>
      )}
      {(p.status === "pending" || p.status === "needs_review") && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Review note (optional)" className={`${input} flex-1 min-w-[12rem] !py-1.5`} />
          <Button className={small} disabled={!!busy} onClick={() => act("approve")}>{busy === "approve" ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve</Button>
          <Button variant="secondary" className={small} onClick={() => setEditing(true)}><Pencil size={14} /> Edit</Button>
          <Button variant="secondary" className={small} disabled={!!busy} onClick={() => act("reject")}>{busy === "reject" ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />} Reject</Button>
        </div>
      )}
      {err && <div className="text-xs text-red-500">{err}</div>}
    </div>
  );
}

export function ForgePanel({ topics, group }: { topics: string[]; group: string }) {
  const [status, setStatus] = React.useState("pending,needs_review");
  const [data, setData] = React.useState<{ total: number; counts: Record<string, number>; programs: Prog[] } | null>(null);
  const [jobs, setJobs] = React.useState<Job[]>([]);
  const [page, setPage] = React.useState(0);
  const per = 10;
  const load = React.useCallback(async () => {
    const [p, j] = await Promise.all([
      adminFetch(`/api/forge/programs?status=${status}&offset=${page * per}&limit=${per}`),
      adminFetch("/api/forge/jobs"),
    ]);
    if (p.ok) {
      const list = await p.json();
      // the list endpoint omits the heavy program/instance; drafts + provenance are enough to review
      setData(list);
    }
    if (j.ok) setJobs(await j.json());
  }, [status, page]);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => {
    if (!jobs.some(j => j.status === "queued" || j.status === "running")) return;
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [jobs, load]);
  const c = data?.counts || {};
  return (
    <div className="space-y-4">
      <NewJob topics={topics} group={group} onQueued={load} />
      <Jobs jobs={jobs} />
      <div className="flex flex-wrap items-center gap-2">
        {([["pending,needs_review", `To review (${(c.pending || 0) + (c.needs_review || 0)})`], ["approved", `Approved (${c.approved || 0})`], ["rejected", `Rejected (${c.rejected || 0})`]] as const).map(([k, label]) => (
          <button key={k} onClick={() => { setStatus(k); setPage(0); }} className={`px-3 py-1 rounded-full text-sm ${status === k ? "bg-teal-500 text-white" : "bg-slate-200 dark:bg-slate-800"}`}>{label}</button>
        ))}
        <span className="flex-1" />
        <TranslateButton scope={{ verified_only: true, entities: ["question"] }} what="all approved (verified) questions" />
        <Button variant="secondary" className={small} onClick={load}><RefreshCw size={14} /> Refresh</Button>
      </div>
      {!data ? <Loader2 className="animate-spin mx-auto" /> : data.programs.length === 0 ? <p className="text-sm text-slate-500">Nothing here.</p> : (
        <div className="space-y-3">{data.programs.map(p => <ProgramCard key={p.id} p={p} onChanged={load} />)}</div>
      )}
      {data && data.total > per && (
        <div className="flex gap-2 justify-center text-sm">
          <button disabled={page === 0} onClick={() => setPage(p => p - 1)} className="disabled:opacity-40">← prev</button>
          <span>{page + 1} / {Math.ceil(data.total / per)}</span>
          <button disabled={(page + 1) * per >= data.total} onClick={() => setPage(p => p + 1)} className="disabled:opacity-40">next →</button>
        </div>
      )}
    </div>
  );
}
