"use client";

import React, { useEffect, useMemo, useState } from "react";

export function AnimatedGreeting({ name }: { name: string }) {
  const [phase, setPhase] = useState<"init" | "in" | "out">("init");

  const text = useMemo(() => {
    const h = new Date().getHours();
    const prefix =
      h < 6 ? "凌晨了，" : h < 11 ? "早上好，" : h < 14 ? "中午好，" : h < 18 ? "下午好，" : "晚上好，";
    return `${prefix}${name}`;
  }, [name]);

  const chars = useMemo(() => Array.from(text), [text]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase("in");
      return;
    }

    const IN_STEP = 62;
    const IN_DUR = 340;
    const HOLD = 3000;
    const OUT_STEP = 26;
    const OUT_DUR = 260;
    const GAP = 640;

    let timer: ReturnType<typeof setTimeout>;
    const show = () => {
      setPhase("in");
      timer = setTimeout(hide, IN_STEP * Math.max(0, chars.length - 1) + IN_DUR + HOLD);
    };
    const hide = () => {
      setPhase("out");
      timer = setTimeout(show, OUT_STEP * Math.max(0, chars.length - 1) + OUT_DUR + GAP);
    };

    timer = setTimeout(show, 200);
    return () => clearTimeout(timer);
  }, [chars.length, text]);

  return (
    <h1 className="text-[24px] font-semibold tracking-[-0.025em] leading-[1.4] text-[#131a22]" aria-label={text}>
      {chars.map((ch, idx) => {
        const isIn = phase === "in";
        const delay = isIn ? idx * 62 : idx * 26;
        const duration = isIn ? 340 : 260;
        return (
          <span
            key={`${idx}-${ch}`}
            aria-hidden="true"
            className={`greeting-ch ${isIn ? "in" : ""}`}
            style={{
              transitionDelay: `${delay}ms`,
              transitionDuration: `${duration}ms`,
            }}
          >
            {ch === " " ? "\u00a0" : ch}
          </span>
        );
      })}
    </h1>
  );
}
