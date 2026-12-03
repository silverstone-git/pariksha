// KB skills per topic group (outsie /admin/kb-skill-map): which agentcyto knowledge-base skills ground the
// tutor, question generation and forge for each group, and the group's level (school levels get the friendly
// tutor). Unmapped groups fall back to name inference ("Class 11 Physics" -> physics-senior-secondary).
import React from "react";
import { Loader2, RefreshCw, Save, Trash2 } from "lucide-react";
import { Button } from "../components/Button";
import { formatGroupLabel } from "../utils";
import { adminFetch } from "./adminAuth";

type Row = { group: string; skills: string[]; level: string | null; mapped: boolean; updated_by?: string | null; updated_at?: string | null };
type Skill = { skill: string; title: string; documents: number };

const small = "!px-3 !py-1.5 text-sm";
const select = "rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm";

function RowEditor({ row, skills, levels, onSaved }: { row: Row; skills: Skill[]; levels: string[]; onSaved: () => void }) {
  const [chosen, setChosen] = React.useState<string[]>(row.skills);
  const [level, setLevel] = React.useState<string>(row.level || "");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const dirty = chosen.join(",") !== row.skills.join(",") || (level || null) !== row.level;

  const save = async () => {
    setBusy(true); setErr(null);
    const r = await adminFetch(`/admin/kb-skill-map/${encodeURIComponent(row.group)}`, {
      method: "PUT", body: JSON.stringify({ skills: chosen, level: level || null }),
    });
    setBusy(false);
    if (r.ok) onSaved(); else setErr((await r.json().catch(() => ({}))).detail || `Error ${r.status}`);
  };
  const remove = async () => {
    if (!confirm(`Remove the mapping for ${row.group}? It falls back to name inference.`)) return;
    setBusy(true);
    await adminFetch(`/admin/kb-skill-map/${encodeURIComponent(row.group)}`, { method: "DELETE" });
    setBusy(false); onSaved();
  };
  const toggle = (s: string) => setChosen(c => (c.includes(s) ? c.filter(x => x !== s) : c.length >= 5 ? c : [...c, s]));

  return (
    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <div className="font-semibold">{formatGroupLabel(row.group)}</div>
        <code className="text-xs text-slate-500">{row.group}</code>
        {!row.mapped && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600">unmapped: inferred from the name</span>}
        <div className="ml-auto flex items-center gap-2">
          <select value={level} onChange={e => setLevel(e.target.value)} className={select} title="Level (school levels get the friendly tutor)">
            <option value="">level: none</option>
            {levels.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          <Button className={small} disabled={!dirty || busy || chosen.length === 0} onClick={save}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save
          </Button>
          {row.mapped && <Button variant="secondary" className={small} disabled={busy} onClick={remove}><Trash2 size={14} /></Button>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {skills.map(s => (
          <button key={s.skill} onClick={() => toggle(s.skill)} title={`${s.documents} documents`}
            className={`px-2 py-1 rounded-full text-xs border ${chosen.includes(s.skill)
              ? "bg-teal-500 text-white border-teal-500" : "border-slate-300 dark:border-slate-700 text-slate-500"}`}>
            {s.skill}
          </button>
        ))}
      </div>
      {err && <div className="text-sm text-red-500 mt-2">{err}</div>}
    </div>
  );
}

export function KbSkillsPanel() {
  const [data, setData] = React.useState<{ groups: Row[]; skills: Skill[]; levels: string[] } | null>(null);
  const [onlyUnmapped, setOnlyUnmapped] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    const r = await adminFetch("/admin/kb-skill-map");
    if (r.ok) setData(await r.json()); else setError(`Could not load (${r.status})`);
  }, []);
  React.useEffect(() => { load(); }, [load]);

  if (error) return <div className="text-red-500">{error}</div>;
  if (!data) return <Loader2 className="animate-spin mx-auto" />;
  const rows = data.groups.filter(g => !onlyUnmapped || !g.mapped);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Which knowledge-base skills (agentcyto) ground the AI tutor, question generation and verified generation for
        each topic group. School levels (middle-school, secondary, senior-secondary) make the tutor simpler and friendlier.
        Unmapped groups guess from their name.
      </p>
      <div className="flex items-center gap-3">
        <label className="text-sm flex items-center gap-2">
          <input type="checkbox" checked={onlyUnmapped} onChange={e => setOnlyUnmapped(e.target.checked)} /> Only unmapped
        </label>
        <span className="text-sm text-slate-500">{data.groups.filter(g => g.mapped).length}/{data.groups.length} mapped</span>
        <Button variant="secondary" className={`${small} ml-auto`} onClick={load}><RefreshCw size={14} /> Refresh</Button>
      </div>
      {rows.map(r => <RowEditor key={`${r.group}:${r.skills.join(",")}:${r.level}`} row={r} skills={data.skills} levels={data.levels} onSaved={load} />)}
      {rows.length === 0 && <div className="text-sm text-slate-500">Every group is mapped.</div>}
    </div>
  );
}
