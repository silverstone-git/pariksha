import React, { useRef, useEffect, useMemo } from "react";
import "katex/dist/katex.min.css";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import renderMathInElement from "katex/dist/contrib/auto-render";
import { cleanLatex } from "../latexCheck";

interface LatexProps {
  children: React.ReactNode;
}

/**
 * LaTeX component that renders math using KaTeX.
 * Specifically handles double-escaping and missing delimiters from LLM output.
 * The clean-up lives in latexCheck.ts so the admin publish check uses the exact same text.
 */
export const Latex = ({ children }: LatexProps) => {
  const ref = useRef<HTMLDivElement>(null);

  const cleaned = useMemo(() => (typeof children === "string" ? cleanLatex(children) : children), [children]);

  useEffect(() => {
    if (ref.current) {
      try {
        renderMathInElement(ref.current, {
          delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "$", right: "$", display: false },
            { left: "\\(", right: "\\)", display: false },
            { left: "\\[", right: "\\]", display: true }
          ],
          throwOnError: false,
          errorColor: "#f87171",
          ignoredTags: ["script", "style", "head", "pre", "code"]
        });
      } catch (e) {
        console.error("KaTeX rendering error:", e);
      }
    }
  }, [cleaned]);

  return <div ref={ref} className="latex-container block w-full">{cleaned}</div>;
};
