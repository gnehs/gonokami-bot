import { useLayoutEffect, useRef, useState } from "react";
import { formatPredicted, formatRange, formatTime, isToday } from "./format.ts";
import type { BoardPhase, Ticket, TicketStatus } from "./ticket.ts";

type Props = {
  tickets: Ticket[];
  failure: { target: number; message: string } | null;
  onSubscribe: (target: number) => Promise<void>;
  onDismiss: (ticket: Ticket) => Promise<void>;
};

/** One continuous strip of paper hanging from the machine's slot, a perforation between tickets. */
export function TicketStrip({ tickets, failure, onSubscribe, onDismiss }: Props) {
  const strip = useRef<HTMLOListElement>(null);
  const shown = useRef(tickets.map((ticket) => ticket.target));

  // A newly looked-up number feeds out of the slot, pushing the older tickets down with it.
  useLayoutEffect(() => {
    const isNew = tickets.length > 0 && !shown.current.includes(tickets[0].target);
    shown.current = tickets.map((ticket) => ticket.target);
    const printed = strip.current?.firstElementChild;
    if (!isNew || !printed || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    strip.current!.animate(
      [{ transform: `translateY(${-printed.getBoundingClientRect().height}px)` }, { transform: "none" }],
      { duration: 620, easing: "cubic-bezier(0.32, 0.72, 0, 1)" }
    );
  }, [tickets]);

  if (tickets.length === 0) return null;
  return (
    <div className="strip-mouth">
      <ol ref={strip} className="strip" aria-label="你的號碼">
        {tickets.map((ticket) => (
          <TicketItem
            key={`${ticket.target}:${ticket.subscription?.chatId ?? "lookup"}`}
            ticket={ticket}
            failure={failure?.target === ticket.target ? failure.message : null}
            onSubscribe={onSubscribe}
            onDismiss={onDismiss}
          />
        ))}
      </ol>
    </div>
  );
}

const NO_TIME: Record<BoardPhase, { headline: string; note: string }> = {
  calling: { headline: "算算中", note: "榮勾絲揪正在掐熊掌" },
  opening: { headline: "算算中", note: "榮勾絲揪正在掐熊掌" },
  break: { headline: "等看板", note: "看板停很久了，動起來再幫你算" },
  closed: { headline: "等開店", note: "今天開始叫號後再幫你算" },
  offline: { headline: "等連線", note: "看板連上後再幫你算" },
};

function wait(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} 分鐘`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours} 小時 ${minutes % 60} 分` : `${hours} 小時`;
}

function describe(status: TicketStatus): { label: string; headline: string; note: string; detail?: string } {
  switch (status.kind) {
    case "waiting": {
      const { likely, earliest, latest } = status.call;
      return {
        label: "預計叫到",
        headline: isToday(likely) ? formatTime(likely) : formatPredicted(likely),
        note: status.soon ? `只剩 ${status.ahead} 號，往店門口移動` : `還有 ${status.ahead} 號，約 ${wait(likely - Date.now())}`,
        detail: earliest < latest ? `多半在 ${formatRange(earliest, latest)} 之間` : undefined,
      };
    }
    case "called":
      return { label: "現在", headline: "叫到了", note: "輪到你了，快去店門口" };
    case "nextSession":
      return { label: "這張算", headline: "下一場", note: "換場重新叫號後再幫你算" };
    case "noTime":
      return { label: "預計叫到", ...NO_TIME[status.phase] };
  }
}

function TicketItem({ ticket, failure, onSubscribe, onDismiss }: { ticket: Ticket; failure: string | null } & Pick<Props, "onSubscribe" | "onDismiss">) {
  const [busy, setBusy] = useState(false);
  const { target, status, subscription } = ticket;
  const { label, headline, note, detail } = describe(status);
  const urgent = status.kind === "called" || (status.kind === "waiting" && status.soon);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="ticket" data-urgent={urgent || undefined} aria-busy={busy}>
      <div className="ticket-main">
        <div>
          <p className="ticket-label">你的號碼</p>
          <p className="ticket-figure num">{target}</p>
        </div>
        <div className="text-right">
          <p className="ticket-label">{label}</p>
          <p className="ticket-figure num">{headline}</p>
        </div>
      </div>
      <p className="ticket-note">{note}</p>
      {detail && <p className="ticket-detail num">{detail}</p>}
      <div className="ticket-foot">
        {subscription ? (
          <>
            <p>通知在：{subscription.place}</p>
            <button type="button" disabled={busy} onClick={() => run(() => onDismiss(ticket))} className="press ticket-quiet">
              取消通知
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => run(() => onDismiss(ticket))} className="press ticket-quiet">
              撕掉
            </button>
            {status.kind !== "called" && (
              <button type="button" disabled={busy} onClick={() => run(() => onSubscribe(target))} className="press ticket-action">
                {busy ? "登記中…" : "叫到通知我"}
              </button>
            )}
          </>
        )}
      </div>
      {failure && status.kind !== "called" && (
        <p role="alert" className="ticket-failure">
          {failure}
        </p>
      )}
    </li>
  );
}
