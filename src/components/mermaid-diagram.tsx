"use client";

import { useEffect, useId, useRef, useState } from "react";

export function MermaidDiagram({ source }: { source: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reactId = useId();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    let pass = 0;

    async function render() {
      const generation = ++pass;
      try {
        const mermaid = (await import("mermaid")).default;
        const dark = document.documentElement.classList.contains("dark");
        mermaid.initialize({
          startOnLoad: false,
          theme: dark ? "dark" : "neutral",
          securityLevel: "loose",
          flowchart: { useMaxWidth: true, htmlLabels: true, curve: "basis" },
        });
        const renderId = `mermaid-${reactId.replace(/:/g, "")}-${generation}`;
        const { svg } = await mermaid.render(renderId, source);
        if (cancelled || generation !== pass || !containerRef.current) return;
        containerRef.current.innerHTML = svg;
        setError(null);
      } catch (err) {
        if (cancelled || generation !== pass) return;
        setError(err instanceof Error ? err.message : "Could not render diagram.");
      }
    }

    void render();
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      void render();
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [reactId, source]);

  if (error) {
    return (
      <p className="rounded-[10px] border border-hibiscus/40 bg-paper px-4 py-3 text-sm text-hibiscus">
        {error}
      </p>
    );
  }

  return (
    <div
      ref={containerRef}
      className="min-h-[24rem] w-full overflow-x-auto rounded-[10px] border border-line bg-paper p-4 [&_svg]:mx-auto [&_svg]:max-w-full"
      aria-label="Leilo business structure diagram"
    />
  );
}