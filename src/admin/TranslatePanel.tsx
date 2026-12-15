// Translations (languages plan Phase 2: ../outstagram_mobile/docs/i18n.md). A "Translate" button wherever content is
// prepared opens a dialog with one checkbox per enabled language and queues a job on outsie; the cloud worker
// (Cloud Run Job "translate") does the rest. The Translations tab shows coverage, jobs and progress, the items to
// look at (flagged by the checks, hidden by user reports, reported) and a side-by-side editor. An edit is saved as
// "reviewed" and later jobs leave it alone unless the English changes.
import React from "react";
import { Languages, Loader2, RefreshCw, X, AlertTriangle, Check, Save, Play } from "lucide-react";
import { Button } from "../components/Button";
import { Latex } from "../components/Latex";
import { API_BASE_URL } from "../utils";
import { fieldsLatexIssues, issuesConfirm } from "../latexCheck";
import { adminFetch } from "./adminAuth";

type Lang = { code: string; name: string; native: string };
export type Scope = {
  ids?: string[]; papers?: string[]; topics?: number[]; groups?: number[]; exams?: string[];
  entities?: ("question" | "pyq_question")[]; fields?: string[]; redo?: boolean; verified_only?: boolean;
};
type Job = {
  id: string; langs: string[]; scope: Scope; status: string; model?: string; error?: string | null;
  progress: Record<string, { total: number; done: number; flagged: number }>;
  usage: { calls?: number; prompt_tokens?: number; completion_tokens?: number };
  created_by?: string; created_at: string; updated_at: string; finished_at?: string | null;
};
type Item = { entity: string; id: string; lang: string; status: string; issues?: string[] | null; reports: number; fields: string[]; updated_at: string };
type Detail = {
  entity: string; id: string; lang: string; english: Record<string, string | string[]>; fields: Record<string, string | string[]>;
  current: string[]; stale: string[]; status: string | null; issues?: string[] | null; reviewed: string[];
  reports: { field?: string | null; note?: string | null; created_at: string; resolved: boolean }[];
};
type Coverage = Record<string, { name: string; entities: Record<string, { items: number; complete: number; flagged: number; bad: number; fields: Record<string, { have: number; of: number }> }> }>;

const input = "rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm";
const small = "!px-3 !py-1.5 text-sm";
const ACTIVE = new Set(["pending", "queued", "running"]);
const RUNNING = new Set(["queued", "running"]);
const STUCK_MS = 15 * 60 * 1000; // matches the server: no progress report for this long = the worker stopped
const ENTITY_NAME: Record<string, string> = { question: "Question bank", pyq_question: "Past papers" };

async function detail(r: Response) {
  const j = await r.json().catch(() => ({}));
  return typeof j.detail === "string" ? j.detail : `HTTP ${r.status}`;
}

let langCache: Promise<Lang[]> | null = null;
/** The languages content can be translated into (every enabled one except the default, English). */
function targetLanguages(): Promise<Lang[]> {
  langCache ??= fetch(`${API_BASE_URL}/languages`).then(r => r.json())
    .then((d: { default: string; languages: Lang[] }) => d.languages.filter(l => l.code !== d.default))
    .catch(() => { langCache = null; return []; });
  return langCache;
}

const jobLine = (j: Job) => {
  const p = Object.values(j.progress || {});
  const total = p.reduce((a, x) => a + (x.total || 0), 0), done = p.reduce((a, x) => a + (x.done || 0), 0);
  return { total, done, flagged: p.reduce((a, x) => a + (x.flagged || 0), 0) };
};

/** "Translate" + the language dialog. `scope` = what to translate; `what` names it in the dialog. */
export function TranslateButton({ scope, what, className = "", compact = false }: { scope: Scope; what: string; className?: string; compact?: boolean }) {
  const [open, setOpen] = React.useState(false);
  return <>
    {compact
      ? <button title={`Translate ${what}`} onClick={() => setOpen(true)} className={`p-2 hover:text-teal-500 ${className}`}><Languages size={16} /></button>
      : <Button variant="secondary" className={`${small} ${className}`} onClick={() => setOpen(true)}><Languages size={14} /> Translate</Button>}
    {open && <TranslateDialog scope={scope} what={what} onClose={() => setOpen(false)} />}
  </>;
}

export function TranslateDialog({ scope, what, onClose }: { scope: Scope; what: string; onClose: () => void }) {
  const [langs, setLangs] = React.useState<Lang[] | null>(null);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [redo, setRedo] = React.useState(false);
  const [startNow, setStartNow] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [job, setJob] = React.useState<Job | null>(null);
  React.useEffect(() => { targetLanguages().then(ls => { setLangs(ls); setPicked(new Set(ls.map(l => l.code))); }); }, []);
  // follow the job while the dialog is open
  React.useEffect(() => {
    if (!job || !RUNNING.has(job.status)) return;
    const t = setTimeout(async () => {
      const r = await adminFetch(`/api/translate/jobs/${job.id}`);
      if (r.ok) setJob(await r.json());
    }, 4000);
    return () => clearTimeout(t);
  }, [job]);
  const go = async () => {
    setBusy(true); setMsg("");
    const r = await adminFetch("/api/translate/jobs", { method: "POST", body: JSON.stringify({ langs: [...picked], scope: { ...scope, redo } }) });
    setBusy(false);
    if (!r.ok) { setMsg(await detail(r)); return; }
    const j: Job = await r.json();
    if (!startNow) { setJob(j); setMsg("Queued as pending: start it in the Translations tab."); return; }
    const s = await adminFetch(`/api/translate/jobs/${j.id}/start`, { method: "POST" });
    const started = s.ok ? await s.json() : null;
    setJob({ ...j, status: "queued" });
    setMsg(!started ? await detail(s) : started.dispatched ? "Started: the translation worker is running."
      : "Queued, but the worker didn't start (TRANSLATE_JOB not set on the server?).");
  };
  const line = job ? jobLine(job) : null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 text-slate-800 dark:text-slate-100" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold flex items-center gap-2"><Languages size={18} className="text-teal-500" /> Translate {what}</h3>
          <button onClick={onClose} className="text-slate-500"><X size={18} /></button>
        </div>
        {langs === null ? <Loader2 className="animate-spin" /> : langs.length === 0 ? <p className="text-sm text-slate-500">No translation languages are enabled on the server.</p> : <>
          <p className="text-sm text-slate-500 mb-2">Question text, options, explanations and hints. Only what has no up-to-date translation is sent; maths stays exactly as written.</p>
          <div className="space-y-1 mb-3">
            {langs.map(l => (
              <label key={l.code} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={picked.has(l.code)} onChange={e => {
                  const s = new Set(picked); if (e.target.checked) s.add(l.code); else s.delete(l.code); setPicked(s);
                }} />
                {l.native.startsWith(l.name) ? l.native : `${l.name} (${l.native})`}
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm mb-4 text-slate-600 dark:text-slate-400">
            <input type="checkbox" checked={redo} onChange={e => setRedo(e.target.checked)} />
            Redo machine translations that are already up to date (reviewed edits are kept)
          </label>
          <label className="flex items-center gap-2 text-sm mb-4 -mt-2 text-slate-600 dark:text-slate-400">
            <input type="checkbox" checked={startNow} onChange={e => setStartNow(e.target.checked)} />
            Start now (otherwise it waits as pending in the Translations tab)
          </label>
          {!job && <Button className={small} disabled={busy || picked.size === 0} onClick={go}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Languages size={14} />} Translate</Button>}
        </>}
        {msg && <p className="text-sm mt-3">{msg}</p>}
        {job && line && (
          <div className="mt-3 text-sm">
            <span className="font-mono text-xs">{job.id}</span> · {job.status}
            {line.total > 0 && <> · {line.done}/{line.total} items{line.flagged ? ` · ${line.flagged} flagged` : ""}</>}
            {job.status === "done" && line.total === 0 && <> · everything was already translated</>}
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, en, value, onChange, editing }: { label: string; en: string; value: string; onChange: (v: string) => void; editing: boolean }) {
  return (
    <div className="grid md:grid-cols-2 gap-3 py-2 border-b border-slate-200 dark:border-slate-800">
      <div><div className="text-xs text-slate-500 mb-1">{label} · English</div><Latex>{en}</Latex></div>
      <div>
        <div className="text-xs text-slate-500 mb-1">{label}</div>
        {editing ? <textarea className={`${input} w-full font-mono`} rows={Math.min(10, Math.max(2, Math.ceil(value.length / 70)))} value={value} onChange={e => onChange(e.target.value)} />
          : value ? <Latex>{value}</Latex> : <span className="text-sm text-slate-400">(English is shown)</span>}
      </div>
    </div>
  );
}

function Editor({ entity, id, lang, onSaved, onClose }: { entity: string; id: string; lang: string; onSaved: () => void; onClose: () => void }) {
  const [d, setD] = React.useState<Detail | null>(null);
  const [draft, setDraft] = React.useState<Record<string, string | string[]>>({});
  const [editing, setEditing] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const load = React.useCallback(async () => {
    const r = await adminFetch(`/api/translate/items/${entity}/${encodeURIComponent(id)}/${lang}`);
    if (!r.ok) { setMsg(await detail(r)); return; }
    const j: Detail = await r.json();
    setD(j);
    const init: Record<string, string | string[]> = {};
    for (const [k, en] of Object.entries(j.english)) init[k] = j.fields[k] ?? (Array.isArray(en) ? en.map(() => "") : "");
    setDraft(init);
  }, [entity, id, lang]);
  React.useEffect(() => { load(); }, [load]);
  const draftLatex = React.useMemo(() => fieldsLatexIssues(draft), [draft]);
  const save = async () => {
    if (!d) return;
    const changed: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(draft)) {
      if (JSON.stringify(v) !== JSON.stringify(d.fields[k]) || d.stale.includes(k)) changed[k] = v;
    }
    if (!Object.keys(changed).length) { setMsg("Nothing changed."); return; }
    const changedLatex = fieldsLatexIssues(changed);
    if (changedLatex.length > 0 && !confirm(issuesConfirm("Save anyway?", changedLatex))) return;
    const r = await adminFetch(`/api/translate/items/${entity}/${encodeURIComponent(id)}/${lang}`, { method: "PUT", body: JSON.stringify({ fields: changed }) });
    if (!r.ok) { setMsg(await detail(r)); return; }
    setMsg("Saved as reviewed."); setEditing(false); await load(); onSaved();
  };
  if (!d) return <div className="p-4">{msg || <Loader2 className="animate-spin" />}</div>;
  const rows: { key: string; label: string; en: string; get: () => string; set: (v: string) => void }[] = [];
  for (const [k, en] of Object.entries(d.english)) {
    if (Array.isArray(en)) en.forEach((e, i) => rows.push({
      key: `${k}.${i}`, label: `${k === "options" ? "Option" : "Hint"} ${i + 1}`, en: e,
      get: () => ((draft[k] as string[]) || [])[i] || "",
      set: v => setDraft(p => { const arr = [...((p[k] as string[]) || [])]; arr[i] = v; return { ...p, [k]: arr }; }),
    }));
    else rows.push({ key: k, label: k === "question" ? "Question" : "Explanation", en, get: () => (draft[k] as string) || "", set: v => setDraft(p => ({ ...p, [k]: v })) });
  }
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 mb-4">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="font-mono text-xs">{d.entity}/{d.id}</span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-500/15">{d.lang} · {d.status || "not translated"}</span>
        {d.reviewed.length > 0 && <span className="text-xs text-emerald-600">reviewed: {d.reviewed.join(", ")}</span>}
        {d.stale.length > 0 && <span className="text-xs text-amber-600">English changed since: {d.stale.join(", ")}</span>}
        <div className="flex-1" />
        {editing ? <Button className={small} onClick={save}><Save size={14} /> Save as reviewed</Button>
          : <Button variant="secondary" className={small} onClick={() => setEditing(true)}>Edit</Button>}
        <button onClick={onClose} className="text-slate-500"><X size={18} /></button>
      </div>
      {d.issues?.length ? <div className="text-sm text-amber-600 dark:text-amber-400 mb-2">{d.issues.map((x, i) => <div key={i}><AlertTriangle size={12} className="inline" /> {x}</div>)}</div> : null}
      {draftLatex.length > 0 && (
        <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400 space-y-1 mb-2" data-testid="latex-issues">
          <div className="font-semibold flex items-center gap-1"><AlertTriangle size={12} /> {draftLatex.length} LaTeX issue{draftLatex.length > 1 ? "s" : ""}</div>
          {draftLatex.map((x, i) => <div key={i} className="break-words">{x}</div>)}
        </div>
      )}
      {d.reports.filter(r => !r.resolved).map((r, i) => <div key={i} className="text-sm text-red-500">Report{r.field ? ` (${r.field})` : ""}: {r.note || "no note"}</div>)}
      {rows.map(r => <Field key={r.key} label={r.label} en={r.en} value={r.get()} onChange={r.set} editing={editing} />)}
      {msg && <p className="text-sm mt-2">{msg}</p>}
    </div>
  );
}

export function TranslationsPanel() {
  const [cov, setCov] = React.useState<Coverage | null>(null);
  const [jobs, setJobs] = React.useState<Job[]>([]);
  const [status, setStatus] = React.useState("flagged");
  const [items, setItems] = React.useState<Item[] | null>(null);
  const [open, setOpen] = React.useState<Item | null>(null);
  const [lookup, setLookup] = React.useState("");
  const [lookupLang, setLookupLang] = React.useState("");
  const [langs, setLangs] = React.useState<Lang[]>([]);
  const [all, setAll] = React.useState(false);

  const loadJobs = React.useCallback(async () => {
    const r = await adminFetch("/api/translate/jobs");
    if (r.ok) setJobs(await r.json());
  }, []);
  const loadCov = React.useCallback(async () => {
    setCov(null);
    const r = await adminFetch("/api/translate/coverage");
    if (r.ok) setCov(await r.json());
  }, []);
  const loadItems = React.useCallback(async () => {
    setItems(null);
    const r = await adminFetch(`/api/translate/items?status=${status}&limit=200`);
    setItems(r.ok ? await r.json() : []);
  }, [status]);
  React.useEffect(() => { loadJobs(); loadCov(); targetLanguages().then(ls => { setLangs(ls); setLookupLang(ls[0]?.code || ""); }); }, [loadJobs, loadCov]);
  React.useEffect(() => { loadItems(); }, [loadItems]);
  const active = jobs.some(j => RUNNING.has(j.status));
  React.useEffect(() => {
    if (!active) return;
    const t = setInterval(loadJobs, 5000);
    return () => clearInterval(t);
  }, [active, loadJobs]);

  const [busyJob, setBusyJob] = React.useState("");
  const [note, setNote] = React.useState("");
  const act = async (id: string, what: "start" | "resume" | "restart" | "cancel") => {
    if (what === "restart" && !confirm("Run this job again from the start? Only what still needs work is sent.")) return;
    setBusyJob(id + what); setNote("");
    const r = await adminFetch(id ? `/api/translate/jobs/${id}/${what}` : "/api/translate/jobs/start", { method: "POST" });
    const j = r.ok ? await r.json() : null;
    setBusyJob("");
    if (!j) setNote(await detail(r));
    else if (what !== "cancel" && j.dispatched === false) setNote("Queued, but the worker didn't start (TRANSLATE_JOB not set on the server?).");
    loadJobs();
  };
  const pending = jobs.filter(j => j.status === "pending").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button className={small} onClick={() => setAll(true)}><Languages size={14} /> Translate everything missing</Button>
        <Button variant="secondary" className={small} disabled={!pending || !!busyJob} onClick={() => act("", "start")}><Play size={14} /> Start all pending ({pending})</Button>
        <Button variant="secondary" className={small} onClick={() => { loadJobs(); loadCov(); loadItems(); }}><RefreshCw size={14} /> Refresh</Button>
        {note && <span className="text-sm text-amber-600">{note}</span>}
      </div>
      {all && <TranslateDialog scope={{}} what="all questions (bank + past papers)" onClose={() => { setAll(false); loadJobs(); }} />}

      <section>
        <h3 className="font-semibold mb-2">Coverage</h3>
        {!cov ? <Loader2 className="animate-spin" /> : Object.entries(cov).map(([code, c]) => (
          <div key={code} className="mb-3">
            <div className="text-sm font-medium mb-1">{c.name} <span className="text-slate-500 font-mono text-xs">{code}</span></div>
            <div className="grid sm:grid-cols-2 gap-3">
              {Object.entries(c.entities).map(([e, s]) => (
                <div key={e} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-sm">
                  <div className="font-medium">{ENTITY_NAME[e] || e}: {s.complete}/{s.items} complete</div>
                  <div className="text-xs text-slate-500 mt-1">
                    {Object.entries(s.fields).map(([f, x]) => `${f} ${x.have}/${x.of}`).join(" · ")}
                  </div>
                  {(s.flagged > 0 || s.bad > 0) && <div className="text-xs text-amber-600 mt-1">{s.flagged} flagged · {s.bad} hidden by reports</div>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section>
        <h3 className="font-semibold mb-2">Jobs</h3>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
          {jobs.length === 0 && <p className="p-3 text-sm text-slate-500">No translation jobs yet.</p>}
          {jobs.map(j => {
            const l = jobLine(j);
            const sc = j.scope || {};
            const what = [sc.ids?.length && `${sc.ids.length} items`, sc.papers?.length && `papers ${sc.papers.join(", ")}`,
              sc.exams?.length && `${sc.exams.length} exams`, sc.topics?.length && `${sc.topics.length} topics`,
              sc.verified_only && "verified only", sc.redo && "redo"].filter(Boolean).join(" · ") || "everything";
            return (
              <div key={j.id} className="p-3 text-sm flex flex-wrap items-center gap-2">
                <span className={`text-xs px-2 py-0.5 rounded-full ${j.status === "done" ? "bg-emerald-500/15 text-emerald-600" : j.status === "failed" ? "bg-red-500/15 text-red-500" : ACTIVE.has(j.status) ? "bg-sky-500/15 text-sky-600" : "bg-slate-500/15 text-slate-500"}`}>{j.status}</span>
                <span>{j.langs.join(", ")}</span>
                <span className="text-slate-500">{what}</span>
                {l.total > 0 && <span>{l.done}/{l.total}{l.flagged ? ` · ${l.flagged} flagged` : ""}</span>}
                {ACTIVE.has(j.status) && l.total > 0 && <div className="w-24 h-1.5 rounded bg-slate-200 dark:bg-slate-800"><div className="h-1.5 rounded bg-teal-500" style={{ width: `${(100 * l.done) / l.total}%` }} /></div>}
                {(j.usage?.prompt_tokens || 0) > 0 && <span className="text-xs text-slate-500">{(j.usage.prompt_tokens || 0).toLocaleString()} in / {(j.usage.completion_tokens || 0).toLocaleString()} out tokens</span>}
                <span className="text-xs text-slate-500">{j.created_by} · {new Date(j.created_at + "Z").toLocaleString()}</span>
                {j.error && <span className="text-xs text-red-500 w-full">{j.error}</span>}
                <div className="flex-1" />
                {(() => {
                  const stuck = j.status === "running" && Date.now() - new Date(j.updated_at + "Z").getTime() > STUCK_MS;
                  const btn = (what: "start" | "resume" | "restart" | "cancel", label: string, cls = "text-teal-600 dark:text-teal-400") => (
                    <button key={what} disabled={!!busyJob} className={`text-xs font-medium ${cls} disabled:opacity-40`} onClick={() => act(j.id, what)}>
                      {busyJob === j.id + what ? <Loader2 size={12} className="inline animate-spin" /> : label}
                    </button>
                  );
                  return <span className="flex gap-3">
                    {stuck && <span className="text-xs text-amber-600">no progress for 15 min</span>}
                    {j.status === "pending" && btn("start", "start")}
                    {(j.status === "failed" || j.status === "cancelled" || stuck) && btn("resume", "resume")}
                    {(j.status === "done" || j.status === "failed" || j.status === "cancelled" || stuck) && btn("restart", "restart", "text-slate-500")}
                    {ACTIVE.has(j.status) && btn("cancel", "cancel", "text-red-500")}
                  </span>;
                })()}
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <h3 className="font-semibold">To look at</h3>
          <select value={status} onChange={e => setStatus(e.target.value)} className={input}>
            <option value="flagged">Flagged by the checks</option>
            <option value="reported">Reported by students</option>
            <option value="bad">Hidden (3+ reports)</option>
            <option value="reviewed">Reviewed</option>
          </select>
          <div className="flex-1" />
          <input className={input} placeholder="Question id" value={lookup} onChange={e => setLookup(e.target.value)} />
          <select value={lookupLang} onChange={e => setLookupLang(e.target.value)} className={input}>
            {langs.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
          <Button variant="secondary" className={small} disabled={!lookup.trim() || !lookupLang} onClick={() => {
            const id = lookup.trim();
            // past-paper ids look like gate_2010_q04; bank ids are UUIDs
            setOpen({ entity: /^[a-z]+_\d{4}/.test(id) ? "pyq_question" : "question", id, lang: lookupLang, status: "", reports: 0, fields: [], updated_at: "" });
          }}>Open</Button>
        </div>
        {open && <Editor key={`${open.entity}/${open.id}/${open.lang}`} entity={open.entity} id={open.id} lang={open.lang} onSaved={loadItems} onClose={() => setOpen(null)} />}
        {items === null ? <Loader2 className="animate-spin" /> : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {items.length === 0 && <p className="p-3 text-sm text-slate-500"><Check size={14} className="inline" /> Nothing here.</p>}
            {items.map(it => (
              <button key={`${it.entity}/${it.id}/${it.lang}`} onClick={() => setOpen(it)} className="w-full text-left p-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-900">
                <span className="font-mono text-xs">{it.id}</span> <span className="text-slate-500">· {ENTITY_NAME[it.entity] || it.entity} · {it.lang}</span>
                {it.reports > 0 && <span className="text-red-500"> · {it.reports} report{it.reports > 1 ? "s" : ""}</span>}
                {it.issues?.length ? <div className="text-xs text-amber-600 dark:text-amber-400 truncate">{it.issues.join("; ")}</div> : null}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
