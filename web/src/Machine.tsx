import { useId, useRef, useState, type FormEvent } from "react";
import type { Lookup, QueueReading } from "../../src/lib/api-types.ts";
import { MAX_NUMBER, MIN_NUMBER, parseTargetNumber } from "../../src/lib/queue.ts";
import { admit } from "../../src/lib/subscription.ts";
import { haptic } from "./telegram.ts";
import type { BoardPhase } from "./ticket.ts";

/** The shop's ticket machine: the board's number on its display, and a keypad that prints your ticket from the slot below. */
export function Machine({ reading, phase, onLookup }: { reading: QueueReading | null; phase: BoardPhase; onLookup: (lookup: Lookup) => void }) {
  const live = phase === "calling" || phase === "opening" || phase === "break";
  return (
    <section className="machine" aria-label="叫號看板">
      <div className="machine-display" data-dim={phase !== "calling" || undefined}>
        <p className="machine-label">
          {phase === "calling" && <span className="machine-lamp" aria-hidden="true" />}
          {phase === "break" ? "這場最後叫到" : "目前叫到"}
        </p>
        {live && reading ? (
          <p className="machine-number num" aria-live="polite" aria-label={`${reading.number} 號`}>
            <Digits value={reading.number} />
          </p>
        ) : (
          <p className="machine-number num" aria-label="沒有號碼">
            <span aria-hidden="true">----</span>
          </p>
        )}
      </div>
      {live && reading ? (
        <Keypad reading={reading} onLookup={onLookup} />
      ) : (
        <p className="machine-note">{phase === "offline" ? "連上之後號碼會自己出現" : "通常週五到週日，10:40 開始發號碼牌"}</p>
      )}
      <div className="machine-slot" aria-hidden="true" />
    </section>
  );
}

/** Only the digits that changed roll in, and nothing rolls on first sight. */
function Digits({ value }: { value: number }) {
  const [shown, setShown] = useState<{ value: number; before: number | null }>({ value, before: null });
  if (shown.value !== value) setShown({ value, before: shown.value });
  const before = shown.before === null ? null : String(shown.before);
  return (
    <span aria-hidden="true">
      {[...String(value)].map((digit, place) => (
        <span key={`${place}-${digit}`} className={before !== null && before[place] !== digit ? "machine-digit roll" : "machine-digit"}>
          {digit}
        </span>
      ))}
    </span>
  );
}

function Keypad({ reading, onLookup }: { reading: QueueReading; onLookup: (lookup: Lookup) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function print(value: string) {
    const target = parseTargetNumber(value);
    if (target === null) return setProblem(`號碼是 ${MIN_NUMBER} 到 ${MAX_NUMBER} 之間的四位數`);
    const now = Date.now();
    const admission = admit(target, reading, now);
    if (admission === "passed") return setProblem(`${target} 號已經叫過了`);
    haptic("success");
    onLookup({ target, createdAt: now, waitsForReset: admission === "nextSession" });
    setText("");
    // Puts the phone's keyboard away so the printed ticket is in view.
    input.current?.blur();
  }

  function change(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 4);
    setText(digits);
    setProblem(null);
    // The iOS number pad has no return key; the fourth digit finishes the number.
    if (digits.length === 4 && digits.length > text.length) print(digits);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    print(text);
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="machine-keypad">
        <label className="sr-only" htmlFor={id}>
          你的號碼
        </label>
        <input
          ref={input}
          id={id}
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="go"
          value={text}
          onChange={(event) => change(event.target.value)}
          placeholder="輸入你的號碼"
          aria-invalid={problem !== null}
          aria-describedby={problem ? `${id}-problem` : undefined}
          className="num"
        />
        <button type="submit" className="press">
          幾點輪到我
        </button>
      </div>
      {problem && (
        <p id={`${id}-problem`} role="alert" className="machine-problem">
          {problem}
        </p>
      )}
    </form>
  );
}
