// Shared LaTeX check for the admin: the same clean-up Latex.tsx renders with, then KaTeX with
// throwOnError: true on every math segment ($…$, $$…$$, \(…\), \[…\]). Used by the admin review cards
// and publish confirmations (forge approvals, past-paper publish, community exams, bank add/edit/upload)
// and by the translation editor.
import katex from "katex";

/** The clean-up Latex.tsx applies before KaTeX renders: double-escaped commands, naked environments/symbols. */
export function cleanLatex(text: string): string {
  let out = text;

  // 1. Repair Double Escaping for Commands (\\command -> \command, keeping \\ row breaks)
  out = out.replace(/\\\\([a-zA-Z])/g, "\\$1");

  // 2. Wrap naked environments
  const needsWrapping = (out.includes("\\begin{") || out.includes("\\pmatrix") || out.includes("\\bmatrix")) && !out.includes("$");
  if (needsWrapping) out = `$$ ${out} $$`;

  // 3. Individual symbol repair when there are no delimiters at all
  if (!out.includes("$") && !out.includes("\\(")) {
    const mathSymbols = [
      "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "mu", "nu", "xi", "pi", "rho", "sigma", "tau", "phi", "chi", "psi", "omega",
      "neq", "pm", "times", "div", "sqrt", "frac", "int", "sum", "prod", "mathbf", "mathcal", "mathbb", "text", "partial", "nabla", "infty", "hbar",
    ];
    mathSymbols.forEach(sym => {
      const regex = new RegExp(`\\\\${sym}`, "g");
      if (out.includes(`\\${sym}`)) out = out.replace(regex, `$ \\\\${sym} $`);
    });
  }

  return out;
}

type Segment = { tex: string; display: boolean };

function findClose(text: string, from: number, closer: string): number {
  const n = text.length;
  for (let j = from; j < n; j++) {
    if (closer !== "$" && closer !== "$$" && text.startsWith(closer, j)) return j;
    if (text[j] === "\\") {
      // escaped backslash or escaped delimiter: skip the next character
      j++;
      continue;
    }
    if (closer === "$$" && text[j] === "$" && text[j + 1] === "$") return j;
    if (closer === "$" && text[j] === "$") {
      if (text[j + 1] === "$") { j++; continue; }
      return j;
    }
  }
  return -1;
}

/** Split cleaned text into math segments, reporting unbalanced delimiters. */
function extractSegments(cleaned: string): { segments: Segment[]; issues: string[] } {
  const segments: Segment[] = [];
  const issues: string[] = [];
  const n = cleaned.length;
  let i = 0;
  while (i < n) {
    const c = cleaned[i];
    if (c === "\\") {
      const next = cleaned[i + 1];
      if (next === "(" || next === "[") {
        const closer = next === "(" ? "\\)" : "\\]";
        const opener = next === "(" ? "\\(" : "\\[";
        const end = findClose(cleaned, i + 2, closer);
        if (end < 0) {
          issues.push(`unbalanced ${opener} (missing ${closer})`);
          break;
        }
        segments.push({ tex: cleaned.slice(i + 2, end), display: next === "[" });
        i = end + 2;
        continue;
      }
      i += 2;  // other escapes (\alpha, \$, \{, \\ ...) are plain text outside math
      continue;
    }
    if (c === "$") {
      const display = cleaned[i + 1] === "$";
      const opener = display ? "$$" : "$";
      const start = i + (display ? 2 : 1);
      const end = findClose(cleaned, start, opener);
      if (end < 0) {
        issues.push(`unbalanced ${opener}`);
        break;
      }
      segments.push({ tex: cleaned.slice(start, end), display });
      i = end + (display ? 2 : 1);
      continue;
    }
    i++;
  }
  return { segments, issues };
}

/** Issues in one piece of text: unbalanced delimiters and KaTeX parse errors in any math segment. */
export function latexIssuesIn(text: string | null | undefined): string[] {
  if (!text) return [];
  const cleaned = cleanLatex(text);
  const { segments, issues } = extractSegments(cleaned);
  for (const s of segments) {
    try {
      katex.renderToString(s.tex, { displayMode: s.display, throwOnError: true, strict: "ignore" });
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).split("\n")[0].replace(/^KaTeX parse error:\s*/, "").trim();
      issues.push(`KaTeX: ${msg || "parse error"}`);
    }
  }
  return issues;
}

export type LatexPart = { label: string; text?: string | null };

/** Issues grouped per labelled field: "Option B: KaTeX: ..." */
export function latexIssues(parts: LatexPart[]): string[] {
  const out: string[] = [];
  for (const p of parts) for (const msg of latexIssuesIn(p.text)) out.push(`${p.label}: ${msg}`);
  return out;
}

export type LatexOption = string | { label?: number; value?: string | null; feedback?: string | null } | null | undefined;
export type LatexKeyEquation = { latex?: string | null; name?: string | null; when?: string | null };
export type LatexQuestion = {
  question?: string | null;
  options?: LatexOption[] | null;
  explanation?: string | null;
  hints?: (string | null | undefined)[] | null;
  key_equations?: LatexKeyEquation[] | null;
};

/** Issues for a question: stem, options (and option feedback), explanation and hints. */
export function questionLatexIssues(q: LatexQuestion): string[] {
  const parts: LatexPart[] = [{ label: "Question", text: q.question }];
  (q.options || []).forEach((o, i) => {
    if (o == null) return;
    const letter = typeof o === "object" && typeof o.label === "number"
      ? String.fromCharCode(64 + o.label) : String.fromCharCode(65 + i);
    const value = typeof o === "string" ? o : o.value;
    parts.push({ label: `Option ${letter}`, text: value });
    if (typeof o === "object" && o.feedback) parts.push({ label: `Option ${letter} feedback`, text: o.feedback });
  });
  parts.push({ label: "Explanation", text: q.explanation });
  (q.hints || []).forEach((h, i) => parts.push({ label: `Hint ${i + 1}`, text: h }));
  (q.key_equations || []).forEach((eq, i) => {
    if (eq?.latex) parts.push({ label: `Key equation ${i + 1}`, text: `$$${eq.latex}$$` });
    if (eq?.name) parts.push({ label: `Key equation ${i + 1} name`, text: eq.name });
    if (eq?.when) parts.push({ label: `Key equation ${i + 1} when`, text: eq.when });
  });
  return latexIssues(parts);
}

/** Issues for a translated field map ({question, options, explanation, hints, ...}). */
export function fieldsLatexIssues(fields: Record<string, string | string[] | null | undefined>): string[] {
  const str = (k: string) => (typeof fields[k] === "string" ? (fields[k] as string) : undefined);
  const arr = (k: string) => (Array.isArray(fields[k]) ? (fields[k] as string[]) : undefined);
  const out = questionLatexIssues({
    question: str("question"), options: arr("options"), explanation: str("explanation"), hints: arr("hints"),
  });
  const known = new Set(["question", "options", "explanation", "hints"]);
  for (const [k, v] of Object.entries(fields)) {
    if (known.has(k) || v == null) continue;
    const label = k.charAt(0).toUpperCase() + k.slice(1);
    for (const t of Array.isArray(v) ? v : [v]) for (const msg of latexIssuesIn(t)) out.push(`${label}: ${msg}`);
  }
  return out;
}

/** Confirmation text shown before publishing/saving content that has LaTeX issues. */
export function issuesConfirm(action: string, issues: string[], limit = 10): string {
  const shown = issues.slice(0, limit).join("\n");
  const more = issues.length > limit ? `\n…and ${issues.length - limit} more` : "";
  return `${issues.length} LaTeX issue${issues.length === 1 ? "" : "s"} found:\n\n${shown}${more}\n\n${action}`;
}
