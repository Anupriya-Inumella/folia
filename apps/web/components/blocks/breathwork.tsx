"use client";

import { useEffect, useRef, useState } from "react";
import type { BreathworkBlock } from "@folia/shared";

export function BreathworkBlockView({ block }: { block: BreathworkBlock }) {
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(
    block.phases[0]?.seconds ?? 0,
  );
  const [cycle, setCycle] = useState(1);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  function stop() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setRunning(false);
    setPhaseIdx(0);
    setSecondsLeft(block.phases[0]?.seconds ?? 0);
    setCycle(1);
  }

  function start() {
    if (running) return;
    setRunning(true);
    setPhaseIdx(0);
    setSecondsLeft(block.phases[0]?.seconds ?? 0);
    setCycle(1);

    timerRef.current = setInterval(() => {
      setSecondsLeft((left) => {
        if (left > 1) return left - 1;
        // advance phase
        setPhaseIdx((idx) => {
          const next = idx + 1;
          if (next < block.phases.length) {
            setTimeout(() => setSecondsLeft(block.phases[next].seconds), 0);
            return next;
          }
          // advance cycle
          setCycle((c) => {
            const nc = c + 1;
            if (nc > block.cycle_count) {
              if (timerRef.current) clearInterval(timerRef.current);
              timerRef.current = null;
              setTimeout(() => {
                setRunning(false);
                setPhaseIdx(0);
                setSecondsLeft(block.phases[0]?.seconds ?? 0);
              }, 0);
              return block.cycle_count;
            }
            setTimeout(() => setSecondsLeft(block.phases[0].seconds), 0);
            return nc;
          });
          return 0;
        });
        return 0;
      });
    }, 1000);
  }

  const currentPhase = block.phases[phaseIdx];

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-5 text-zinc-900">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-sky-700">
            Breathwork
          </p>
          <h3 className="text-lg font-semibold">{block.title}</h3>
          <p className="mt-1 text-xs text-zinc-600">
            {block.duration} · {block.best_for}
          </p>
        </div>
        {running ? (
          <button
            type="button"
            onClick={stop}
            className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-sky-700 shadow-sm ring-1 ring-sky-200 hover:bg-sky-50"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={start}
            className="rounded-full bg-sky-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-sky-500"
          >
            Start
          </button>
        )}
      </div>

      <p className="mt-3 text-sm text-zinc-700">{block.intro}</p>

      {running && currentPhase ? (
        <div className="mt-4 flex items-center gap-4 rounded-xl bg-white p-4 shadow-sm">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-sky-100 text-2xl font-semibold text-sky-800">
            {secondsLeft}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-sky-700">
              {currentPhase.label} · cycle {cycle}/{block.cycle_count}
            </p>
            <p className="mt-1 text-sm font-medium text-zinc-900">
              {currentPhase.instruction}
            </p>
          </div>
        </div>
      ) : (
        <ol className="mt-4 space-y-2 text-sm text-zinc-700">
          {block.phases.map((p, i) => (
            <li key={`${p.label}-${i}`} className="flex gap-3">
              <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-sky-200">
                {p.seconds}s
              </span>
              <span>
                <span className="font-medium text-zinc-900">{p.label}.</span>{" "}
                {p.instruction}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
