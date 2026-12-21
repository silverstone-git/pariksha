import { describe, expect, test } from "bun:test";
import { isValidExamConfig, isValidQuestion, richFieldsValid } from "../src/utils";

const base = { question: "Q?", topic: "QM", explanation: "Because.", options: [{ label: 1, text: "a" }], answer_label: 1 };

describe("rich exam fields", () => {
  test("old questions without them stay valid", () => {
    expect(isValidQuestion(base)).toBe(true);
  });
  test("well-formed hints, key_equations and explanation_source pass", () => {
    const q = { ...base, hints: ["Think about symmetry.", "Use Gauss's law."],
      key_equations: [{ latex: "\\oint E\\cdot dA = Q/\\varepsilon_0", name: "Gauss", when: "symmetric charge" }, { latex: "F=ma" }],
      explanation_source: "official" };
    expect(richFieldsValid(q)).toBe(true);
    expect(isValidQuestion(q)).toBe(true);
    expect(isValidExamConfig({ name: "x", questions: [q] })).toBe(true);
  });
  test("bad shapes are refused", () => {
    expect(isValidQuestion({ ...base, hints: "one hint" })).toBe(false);
    expect(isValidQuestion({ ...base, hints: [1] })).toBe(false);
    expect(isValidQuestion({ ...base, key_equations: [{ name: "no latex" }] })).toBe(false);
    expect(isValidQuestion({ ...base, key_equations: { latex: "x" } })).toBe(false);
    expect(isValidQuestion({ ...base, explanation_source: "chatgpt" })).toBe(false);
  });
});
