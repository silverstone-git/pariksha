import { describe, expect, test } from "bun:test";
import { cleanLatex, fieldsLatexIssues, issuesConfirm, latexIssuesIn, questionLatexIssues } from "../src/latexCheck";

describe("latexIssuesIn", () => {
  test("clean text has no issues", () => {
    expect(latexIssuesIn("The energy is $E = mc^2$ and \\(x^2\\) is fine.")).toEqual([]);
    expect(latexIssuesIn("Display: $$\\int_0^1 x\\,dx = \\frac{1}{2}$$")).toEqual([]);
    expect(latexIssuesIn("No math at all.")).toEqual([]);
    expect(latexIssuesIn("Naked \\alpha and \\beta are wrapped")).toEqual([]);
    expect(latexIssuesIn("$\\theta$ and a lone dollar sign \\$5")).toEqual([]);
  });

  test("unbalanced delimiters are reported", () => {
    expect(latexIssuesIn("missing close $x + 1")).toEqual(["unbalanced $"]);
    expect(latexIssuesIn("missing close $$x + 1")).toEqual(["unbalanced $$"]);
    expect(latexIssuesIn("bad \\(x + 1")).toEqual(["unbalanced \\( (missing \\))"]);
    expect(latexIssuesIn("bad \\[x + 1")).toEqual(["unbalanced \\[ (missing \\])"]);
  });

  test("KaTeX parse errors are reported per segment", () => {
    const issues = latexIssuesIn("First $\\frac{1}{$ then $x^$");
    expect(issues.length).toBe(2);
    expect(issues.every(x => x.startsWith("KaTeX:"))).toBe(true);
  });

  test("naked environments are checked after wrapping", () => {
    expect(latexIssuesIn("\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}")).toEqual([]);
    expect(latexIssuesIn("\\begin{pmatrix} 1 & 2").some(x => x.startsWith("KaTeX:"))).toBe(true);
  });

  test("double-escaped commands are cleaned like Latex.tsx", () => {
    expect(cleanLatex("\\\\theta")).toBe("$ \\\\theta $");
    expect(latexIssuesIn("$$\\\\frac{1}{2}$$")).toEqual([]);
  });
});

describe("questionLatexIssues", () => {
  test("labels stem, options, explanation and hints", () => {
    const issues = questionLatexIssues({
      question: "Stem $\\frac{1}{$",
      options: [{ label: 1, value: "$b$" }, { label: 2, value: "$\\frac{1}{$" }],
      explanation: "Explain $\\sqrt{$",
      hints: ["Hint $x^$"],
    });
    expect(issues.some(x => x.startsWith("Question:"))).toBe(true);
    expect(issues.some(x => x.startsWith("Option B: KaTeX:"))).toBe(true);
    expect(issues.some(x => x.startsWith("Option A:"))).toBe(false);
    expect(issues.some(x => x.startsWith("Explanation:"))).toBe(true);
    expect(issues.some(x => x.startsWith("Hint 1:"))).toBe(true);
  });

  test("option feedback is checked too", () => {
    const issues = questionLatexIssues({ question: "ok", options: [{ label: 1, value: "ok", feedback: "$x^$" }] });
    expect(issues.length).toBe(1);
    expect(issues[0].startsWith("Option A feedback:")).toBe(true);
  });
});

describe("fieldsLatexIssues", () => {
  test("translation field maps are checked like questions", () => {
    const issues = fieldsLatexIssues({ question: "ok $x$", options: ["ok", "$\\frac{1}{$"], explanation: "ok", hints: ["$y^$"] });
    expect(issues.some(x => x.startsWith("Option B:"))).toBe(true);
    expect(issues.some(x => x.startsWith("Hint 1:"))).toBe(true);
    expect(issues.some(x => x.startsWith("Question:"))).toBe(false);
  });
});

describe("issuesConfirm", () => {
  test("lists issues and truncates long lists", () => {
    const many = Array.from({ length: 12 }, (_, i) => `Issue ${i + 1}`);
    const text = issuesConfirm("Publish anyway?", many, 10);
    expect(text).toContain("12 LaTeX issues found");
    expect(text).toContain("Issue 10");
    expect(text).not.toContain("Issue 11");
    expect(text).toContain("…and 2 more");
    expect(text).toContain("Publish anyway?");
  });
});
