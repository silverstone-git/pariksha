// Past papers: upload a question-paper PDF (and optionally its answer-key PDF); outsie queues an extraction job that
// a cloud worker runs (render -> vision extraction -> key -> tags). The result is staged here for review: problem
// questions first, each beside its page image. Nothing reaches students until "Publish". Plan:
// problem_generation_paradigm_shift/docs/PDF_UPLOAD_PLAN.md (workspace).
import React from "react";
import { Upload, Loader2, RefreshCw, FileText, AlertTriangle, Check, Trash2, ExternalLink, ChevronLeft, Image as ImageIcon, Save } from "lucide-react";
import { Button } from "../components/Button";
import { Latex } from "../components/Latex";
import { adminFetch } from "./adminAuth";
import { TranslateButton } from "./TranslatePanel";
import { issuesConfirm, questionLatexIssues } from "../latexCheck";

type Opt = { label: number; value: string; figure_url?: string };
type Q = {
  id: string; number: string; section: string; type: "MCQ" | "MSQ" | "NAT" | string; marks: number; negative: number;
  question: string; options?: Opt[] | null; answer_label?: number | null; answer_labels?: number[] | null;
  answer_range?: { min: number; max: number } | null; answer_value?: string | null; answer_source?: string;
  explanation?: string | null; hints?: string[] | null;
  image_path?: string | null; figures?: { url: string; where?: string }[] | null; topic?: string | null;
};
type ReviewNote = { issues?: string[]; notes?: string[]; pages?: number[]; evidence?: Record<string, unknown> | null; edited?: boolean; printed_number?: string };
type Job = {
  id: string; doc_id: string; exam: string; year: number; session?: string | null; publisher: string; key_mode: string;
  status: string; stage?: string | null; progress?: { pages?: number; pages_done?: number; questions?: number } | null;
  error?: string | null; run_url?: string | null; created_at: string; questions: number; flagged: number;
  has_key_pdf: boolean; report?: { pages?: number; kind?: string; key_mode?: string; number_gaps?: string[]; segment_failed_pages?: number; flagged?: number } | null;
};
type Full = Job & { payload?: { paper: { title: string; key_source: string }; questions: Q[] } | null; review?: Record<string, ReviewNote> | null; page_urls: string[] };

const EXAMS: [string, string][] = [["GATE_PH", "gate"], ["CSIR_NET_PS", "net"], ["TIFR_GS", "tifr"], ["JEST_PH", "jest"], ["JAM_PH", "jam"], ["BARC_OCES", "barc"]];
const input = "rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm";
const small = "!px-3 !py-1.5 text-sm";
const letter = (l: number) => String.fromCharCode(64 + l);
const ACTIVE = new Set(["queued", "running"]);

async function detail(r: Response) {
  const j = await r.json().catch(() => ({}));
  return typeof j.detail === "string" ? j.detail : `HTTP ${r.status}`;
}

const chip = (status: string) =>
  status === "review" ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
    : status === "published" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
      : status === "failed" ? "bg-red-500/15 text-red-500"
        : ACTIVE.has(status) ? "bg-sky-500/15 text-sky-600 dark:text-sky-400" : "bg-slate-500/15 text-slate-500";

function NewImport({ onDone }: { onDone: () => void }) {
  const [exam, setExam] = React.useState("TIFR_GS");
  const [year, setYear] = React.useState(new Date().getFullYear());
  const [session, setSession] = React.useState("");
  const [publisher, setPublisher] = React.useState("official");
  const [keyMode, setKeyMode] = React.useState("auto");
  const [paper, setPaper] = React.useState<File | null>(null);
  const [key, setKey] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const prefix = EXAMS.find(e => e[0] === exam)?.[1] || "x";
  const docId = `${prefix}_${year}` + (session.trim() ? "_" + session.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") : "");
  const submit = async () => {
    if (!paper) return;
    setMsg("");
    setBusy("Creating…");
    const r = await adminFetch("/api/pyq-import/jobs", { method: "POST", body: JSON.stringify({
      exam, year, session: session.trim() || null, publisher, key_mode: keyMode, paper_bytes: paper.size, key_bytes: key?.size || null }) });
    if (!r.ok) { setBusy(""); setMsg(await detail(r)); return; }
    const job = await r.json();
    for (const [name, f] of [["paper", paper], ["key", key]] as const) {
      if (!f) continue;
      setBusy(`Uploading ${name}…`);
      const fd = new FormData();
      fd.append("file", f, f.name);
      const u = await adminFetch(`/api/pyq-import/jobs/${job.id}/files/${name}`, { method: "POST", body: fd });
      if (!u.ok) { setBusy(""); setMsg(`${name}: ${await detail(u)}`); onDone(); return; }
    }
    setBusy("Starting…");
    const s = await adminFetch(`/api/pyq-import/jobs/${job.id}/start`, { method: "POST" });
    setBusy("");
    if (!s.ok) { setMsg(await detail(s)); onDone(); return; }
    const st = await s.json();
    setMsg(st.dispatched ? `Queued ${job.doc_id}; the cloud worker has been started.`
      : `Queued ${job.doc_id}. No cloud worker is configured on this server: run  python -m forge.pyq.jobworker --once`);
    setPaper(null); setKey(null);
    onDone();
  };
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3" data-testid="pyq-import-form">
      <div className="font-semibold flex items-center gap-2"><Upload size={16} /> Import a past paper (PDF)</div>
      <div className="flex flex-wrap gap-2">
        <select value={exam} onChange={e => setExam(e.target.value)} className={input} aria-label="Exam">{EXAMS.map(([x]) => <option key={x}>{x}</option>)}</select>
        <input type="number" min={1990} max={2100} value={year} onChange={e => setYear(+e.target.value)} className={`${input} w-24`} aria-label="Year" />
        <input value={session} onChange={e => setSession(e.target.value)} placeholder="Session / track (optional): 06, PhD…" className={`${input} flex-1 min-w-[12rem]`} />
        <select value={publisher} onChange={e => setPublisher(e.target.value)} className={input} aria-label="Publisher">
          <option value="official">official paper</option><option value="coaching">coaching compilation</option></select>
        <select value={keyMode} onChange={e => setKeyMode(e.target.value)} className={input} aria-label="Key" title="Where the answer key comes from">
          <option value="auto">key: automatic</option><option value="key_pdf">key: separate key PDF</option>
          <option value="marked">key: marked on the paper</option><option value="ai">key: AI-solved (unofficial)</option>
          <option value="none">no key</option></select>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">Question paper
          <input type="file" accept="application/pdf,.pdf" onChange={e => setPaper(e.target.files?.[0] || null)} className="text-xs" /></label>
        <label className="flex items-center gap-2">Answer key <span className="text-slate-500">(optional)</span>
          <input type="file" accept="application/pdf,.pdf" onChange={e => setKey(e.target.files?.[0] || null)} className="text-xs" /></label>
      </div>
      <p className="text-xs text-slate-500">Publishes as <code className="font-mono">{docId}</code> (re-importing the same id replaces that paper when you publish). PDFs up to 30 MB.
        Automatic key: a key PDF if you add one; otherwise marks printed on an official paper (ticks, grey or highlighted options); otherwise the coaching answers; otherwise AI solvers (labelled unofficial).</p>
      <div className="flex items-center gap-3">
        <Button className={small} disabled={!!busy || !paper} onClick={submit}>{busy ? <Loader2 className="animate-spin" size={14} /> : <Upload size={14} />} {busy || "Import"}</Button>
        {msg && <span className="text-sm text-slate-600 dark:text-slate-400 font-mono break-all">{msg}</span>}
      </div>
    </div>
  );
}

function JobRow({ j, onOpen, onChanged }: { j: Job; onOpen: () => void; onChanged: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const act = async (path: string, method: string) => {
    setBusy(true);
    const r = await adminFetch(path, { method });
    setBusy(false);
    if (!r.ok) alert(await detail(r));
    onChanged();
  };
  const p = j.progress;
  return (
    <div className="p-3 flex flex-wrap gap-x-4 gap-y-1 items-center text-sm" data-testid="pyq-import-job">
      <span className={`text-xs px-2 py-0.5 rounded-full ${chip(j.status)}`}>{j.status}</span>
      <span className="font-medium font-mono">{j.doc_id}</span>
      <span className="text-slate-500">{j.exam} {j.year}{j.session ? ` · ${j.session}` : ""} · {j.publisher}{j.has_key_pdf ? " · key PDF" : ""}</span>
      {ACTIVE.has(j.status) && <span className="text-xs text-sky-600 dark:text-sky-400 flex items-center gap-1">
        <Loader2 size={12} className="animate-spin" />{j.stage || "waiting for a worker"}{p?.pages ? ` · page ${p.pages_done ?? 0}/${p.pages}` : ""}</span>}
      {(j.status === "review" || j.status === "published") && <span className="text-xs text-slate-500">{j.questions} questions · <span className={j.flagged ? "text-amber-600 dark:text-amber-400" : ""}>{j.flagged} to check</span></span>}
      {j.error && <span className="text-xs text-red-500 break-all">{j.error.slice(0, 160)}</span>}
      <span className="flex-1" />
      {j.run_url && /^https?:/.test(j.run_url) && <a href={j.run_url} target="_blank" rel="noreferrer" className="text-xs text-teal-600 dark:text-teal-400 flex items-center gap-1">run <ExternalLink size={12} /></a>}
      {(j.status === "review" || j.status === "published") && <Button className={small} onClick={onOpen}>{j.status === "review" ? "Review" : "Open"}</Button>}
      {j.status === "failed" && <Button className={small} disabled={busy} onClick={() => act(`/api/pyq-import/jobs/${j.id}/start`, "POST")}><RefreshCw size={14} /> Retry</Button>}
      {j.status !== "running" && <button className="text-xs text-slate-500 hover:text-red-500 flex items-center gap-1" disabled={busy}
        onClick={() => confirm(`Discard the import ${j.doc_id}? A paper that was already published stays published.`) && act(`/api/pyq-import/jobs/${j.id}`, "DELETE")}><Trash2 size={12} /> discard</button>}
      <span className="text-xs text-slate-400">{new Date(j.created_at + "Z").toLocaleString()}</span>
    </div>
  );
}

function answerText(q: Q) {
  if (q.type === "MCQ") return q.answer_label ? letter(q.answer_label) : "—";
  if (q.type === "MSQ") return q.answer_labels?.length ? q.answer_labels.map(letter).join(", ") : "—";
  return q.answer_range ? `${q.answer_range.min} … ${q.answer_range.max}` : q.answer_value || "—";
}

function QuestionReview({ jobId, q, note, pageUrls, editable, onSaved }:
  { jobId: string; q: Q; note?: ReviewNote; pageUrls: string[]; editable: boolean; onSaved: (q: Q | null) => void }) {
  const [showPage, setShowPage] = React.useState(false);
  const [edit, setEdit] = React.useState<Q | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const issues = note?.issues || [];
  const latex = React.useMemo(
    () => questionLatexIssues({ question: q.question, options: q.options, explanation: q.explanation, hints: q.hints }),
    [q.question, q.options, q.explanation, q.hints],
  );
  const save = async (patch: Partial<Q>) => {
    setBusy(true); setErr("");
    const r = await adminFetch(`/api/pyq-import/jobs/${jobId}/questions/${encodeURIComponent(q.id)}`, { method: "PUT", body: JSON.stringify(patch) });
    setBusy(false);
    if (!r.ok) { setErr(await detail(r)); return; }
    setEdit(null);
    onSaved(await r.json());
  };
  const drop = async () => {
    if (!confirm(`Leave ${q.number} out of the paper?`)) return;
    const r = await adminFetch(`/api/pyq-import/jobs/${jobId}/questions/${encodeURIComponent(q.id)}`, { method: "DELETE" });
    if (!r.ok) { setErr(await detail(r)); return; }
    onSaved(null);
  };
  const pages = note?.pages || [];
  const correct = new Set(q.type === "MSQ" ? q.answer_labels || [] : q.answer_label ? [q.answer_label] : []);
  const stemFigs = [q.image_path, ...(q.figures || []).filter(f => (f.where || "stem") === "stem").map(f => f.url)]
    .filter((u, i, a): u is string => !!u && a.indexOf(u) === i);
  return (
    <div className={`rounded-xl border p-4 space-y-2 ${issues.length ? "border-amber-500/60" : "border-slate-200 dark:border-slate-800"}`} data-testid="pyq-review-question">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span className="font-semibold text-sm text-slate-800 dark:text-slate-100">{q.number}</span>
        <span>{q.section} · {q.type} · +{q.marks}{q.negative ? ` / −${q.negative}` : ""}</span>
        {q.topic && <span>{q.topic}</span>}
        {note?.edited && <span className="text-teal-600 dark:text-teal-400">edited</span>}
        <span className="flex-1" />
        {pages.length > 0 && <button className="flex items-center gap-1 hover:text-teal-500" onClick={() => setShowPage(s => !s)}><ImageIcon size={12} /> page {pages.join(", ")}</button>}
      </div>
      {issues.map((x, i) => <p key={i} className="text-xs text-amber-700 dark:text-amber-400 flex gap-1"><AlertTriangle size={12} className="shrink-0 mt-0.5" />{x}</p>)}
      {latex.length > 0 && (
        <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400 space-y-1" data-testid="latex-issues">
          <div className="font-semibold flex items-center gap-1"><AlertTriangle size={12} /> {latex.length} LaTeX issue{latex.length > 1 ? "s" : ""}</div>
          {latex.map((x, i) => <div key={i} className="break-words">{x}</div>)}
        </div>
      )}
      {(note?.notes || []).map((x, i) => <p key={`n${i}`} className="text-xs text-slate-500" title="A clear majority of the key readers agreed; the dissent is shown for reference">{x}</p>)}
      {showPage && pages.map(p => pageUrls[p - 1] && <img key={p} src={pageUrls[p - 1]} alt={`page ${p}`} className="w-full max-w-2xl rounded border border-slate-300 dark:border-slate-700 bg-white" />)}
      <div className="text-sm"><Latex>{q.question}</Latex></div>
      {stemFigs.map(u => <img key={u} src={u} alt="" className="max-h-56 rounded bg-white" />)}
      {q.options && <div className="space-y-1">{q.options.map(o => (
        <div key={o.label} className={`flex gap-2 items-start rounded-lg px-2 py-1 text-sm ${correct.has(o.label) ? "bg-emerald-500/10 ring-1 ring-emerald-500/50" : ""}`}>
          <span className="font-semibold w-5 shrink-0">{letter(o.label)}.</span>
          <span className="min-w-0 flex-1">{!/^\s*\(?figure\)?\s*$/.test(o.value) && <Latex>{o.value}</Latex>}
            {o.figure_url && <img src={o.figure_url} alt="" className="max-h-32 rounded bg-white mt-1" />}</span>
          {correct.has(o.label) && <Check size={14} className="text-emerald-500 shrink-0 mt-1" />}
        </div>))}</div>}
      <p className="text-xs"><span className="text-slate-500">Key:</span> <span className="font-semibold">{answerText(q)}</span>
        {q.answer_source && q.answer_source !== "none" && <span className="text-slate-500"> ({q.answer_source.replace("_", " ")})</span>}</p>
      {note?.evidence && <details className="text-xs text-slate-500"><summary className="cursor-pointer">key evidence</summary>
        <pre className="whitespace-pre-wrap font-mono">{JSON.stringify(note.evidence, null, 1)}</pre></details>}
      {editable && !edit && <div className="flex flex-wrap gap-2 items-center pt-1">
        {q.type === "MCQ" && q.options && <span className="text-xs text-slate-500">Set key:</span>}
        {q.type === "MCQ" && q.options?.map(o => (
          <button key={o.label} disabled={busy} onClick={() => save({ answer_label: o.label, answer_source: q.answer_source && q.answer_source !== "none" ? q.answer_source : "official_key" })}
            className={`text-xs px-2 py-0.5 rounded border ${q.answer_label === o.label ? "border-emerald-500 text-emerald-600" : "border-slate-300 dark:border-slate-700 hover:border-teal-500"}`}>{letter(o.label)}</button>))}
        <button className="text-xs text-teal-600 dark:text-teal-400 hover:underline" onClick={() => setEdit({ ...q })}>edit text</button>
        <button className="text-xs text-slate-500 hover:text-red-500" onClick={drop}>leave out</button>
        {busy && <Loader2 size={12} className="animate-spin" />}
      </div>}
      {edit && <div className="space-y-2 pt-1">
        <textarea value={edit.question} onChange={e => setEdit({ ...edit, question: e.target.value })} rows={4} className={`${input} w-full font-mono text-xs`} aria-label="Question text" />
        {edit.options?.map((o, i) => (
          <div key={o.label} className="flex gap-2 items-center"><span className="text-xs w-5">{letter(o.label)}.</span>
            <input value={o.value} onChange={e => { const opts = [...(edit.options || [])]; opts[i] = { ...o, value: e.target.value }; setEdit({ ...edit, options: opts }); }} className={`${input} flex-1 font-mono text-xs`} /></div>))}
        {edit.type === "NAT" && <div className="flex gap-2 items-center text-xs">
          <span>Answer range</span>
          <input type="number" value={edit.answer_range?.min ?? ""} onChange={e => setEdit({ ...edit, answer_range: { min: +e.target.value, max: edit.answer_range?.max ?? +e.target.value } })} className={`${input} w-28`} />
          <span>to</span>
          <input type="number" value={edit.answer_range?.max ?? ""} onChange={e => setEdit({ ...edit, answer_range: { min: edit.answer_range?.min ?? +e.target.value, max: +e.target.value } })} className={`${input} w-28`} />
        </div>}
        <div className="flex gap-2">
          <Button className={small} disabled={busy} onClick={() => save({ question: edit.question, options: edit.options,
            ...(edit.type === "NAT" && edit.answer_range ? { answer_range: edit.answer_range, answer_value: null } : {}) })}><Save size={14} /> Save</Button>
          <Button className={small} variant="secondary" onClick={() => setEdit(null)}>Cancel</Button>
        </div>
      </div>}
      {err && <p className="text-xs text-red-500">{err}</p>}
    </div>
  );
}

function Review({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  const [job, setJob] = React.useState<Full | null>(null);
  const [flaggedOnly, setFlaggedOnly] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const load = React.useCallback(async () => {
    const r = await adminFetch(`/api/pyq-import/jobs/${jobId}`);
    if (r.ok) setJob(await r.json()); else setMsg(await detail(r));
  }, [jobId]);
  React.useEffect(() => { load(); }, [load]);
  if (!job) return <div className="py-8 text-center"><Loader2 className="animate-spin inline" /> {msg}</div>;
  const qs = job.payload?.questions || [];
  const review = job.review || {};
  const latexByQ = new Map(qs.map(q => [q.id, questionLatexIssues({ question: q.question, options: q.options, explanation: q.explanation, hints: q.hints })]));
  const latexAll = qs.flatMap(q => (latexByQ.get(q.id) || []).map(x => `${q.number}: ${x}`));
  const flagged = qs.filter(q => (review[q.id]?.issues || []).length || (latexByQ.get(q.id) || []).length);
  const shown = flaggedOnly ? flagged : [...flagged, ...qs.filter(q => !(review[q.id]?.issues || []).length && !(latexByQ.get(q.id) || []).length)];
  const keyed = qs.filter(q => answerText(q) !== "—").length;
  const publish = async () => {
    if (latexAll.length > 0 && !confirm(issuesConfirm("Publish anyway?", latexAll))) return;
    if (!confirm(`Publish ${job.doc_id} (${qs.length} questions, ${keyed} with a key) to PYQ mode?`)) return;
    setBusy(true);
    const r = await adminFetch(`/api/pyq-import/jobs/${jobId}/publish`, { method: "POST" });
    setBusy(false);
    setMsg(r.ok ? "Published: students can attempt it under Past papers now." : await detail(r));
    load();
  };
  const rep = job.report || {};
  return (
    <div className="space-y-3" data-testid="pyq-review">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={onBack} className="text-sm text-slate-500 hover:text-teal-500 flex items-center gap-1"><ChevronLeft size={16} /> imports</button>
        <span className="font-semibold">{job.payload?.paper.title || job.doc_id}</span>
        <span className={`text-xs px-2 py-0.5 rounded-full ${chip(job.status)}`}>{job.status}</span>
        <span className="flex-1" />
        {job.status === "published" && <TranslateButton scope={{ papers: [job.doc_id], entities: ["pyq_question"] }} what={job.doc_id} />}
        <Button className={small} disabled={busy || job.status !== "review" || !qs.length} onClick={publish}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Publish</Button>
      </div>
      <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
        <span>{qs.length} questions · {keyed} with a key · key source: {job.payload?.paper.key_source}</span>
        {latexAll.length > 0 && <span className="text-amber-600 dark:text-amber-400">{latexAll.length} LaTeX issue{latexAll.length > 1 ? "s" : ""}</span>}
        {rep.key_mode && <span>key mode: {rep.key_mode}</span>}{!!rep.pages && <span>{rep.pages} pages{rep.kind ? ` (${rep.kind})` : ""}</span>}
        {!!rep.segment_failed_pages && <span className="text-red-500">{rep.segment_failed_pages} pages failed to extract</span>}
        {!!rep.number_gaps?.length && <span className="text-amber-600 dark:text-amber-400">missing numbers: {rep.number_gaps.join(", ")}</span>}
      </div>
      {msg && <p className="text-sm text-teal-600 dark:text-teal-400">{msg}</p>}
      <div className="flex gap-2 text-sm">
        <button onClick={() => setFlaggedOnly(true)} className={`px-3 py-1 rounded-full ${flaggedOnly ? "bg-teal-500 text-white" : "bg-slate-200 dark:bg-slate-800"}`}>To check ({flagged.length})</button>
        <button onClick={() => setFlaggedOnly(false)} className={`px-3 py-1 rounded-full ${!flaggedOnly ? "bg-teal-500 text-white" : "bg-slate-200 dark:bg-slate-800"}`}>All ({qs.length})</button>
      </div>
      {shown.length === 0 && <p className="text-sm text-slate-500 py-6 text-center">Nothing flagged. Spot-check a few under "All", then publish.</p>}
      {shown.map(q => <QuestionReview key={q.id} jobId={jobId} q={q} note={review[q.id]} pageUrls={job.page_urls} editable={job.status === "review"}
        onSaved={() => load()} />)}
    </div>
  );
}

export function PastPapersPanel() {
  const [jobs, setJobs] = React.useState<Job[] | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const [err, setErr] = React.useState("");
  const load = React.useCallback(async () => {
    const r = await adminFetch("/api/pyq-import/jobs");
    if (r.ok) { setJobs(await r.json()); setErr(""); } else setErr(await detail(r));
  }, []);
  React.useEffect(() => { load(); }, [load]);
  const active = (jobs || []).some(j => ACTIVE.has(j.status));
  React.useEffect(() => {
    if (!active || open) return;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [active, open, load]);
  if (open) return <Review jobId={open} onBack={() => { setOpen(null); load(); }} />;
  return (
    <div className="space-y-4" data-testid="past-papers-panel">
      <NewImport onDone={load} />
      <div className="flex items-center gap-2">
        <FileText size={16} /><span className="font-semibold">Imports</span>
        <span className="flex-1" />
        <Button className={small} variant="secondary" onClick={load}><RefreshCw size={14} /> Refresh</Button>
      </div>
      {err && <p className="text-sm text-red-500">{err}</p>}
      {jobs === null ? <div className="py-6 text-center"><Loader2 className="animate-spin inline" /></div>
        : jobs.length === 0 ? <p className="text-sm text-slate-500">No imports yet.</p>
          : <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
            {jobs.map(j => <JobRow key={j.id} j={j} onOpen={() => setOpen(j.id)} onChanged={load} />)}</div>}
    </div>
  );
}
