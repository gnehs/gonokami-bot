import { useState } from "react";
import type { Accuracy, Point, QueueReading } from "../../src/lib/api-types.ts";
import { ApiError, call, toApiError } from "./api.ts";
import { QueueChart } from "./Chart.tsx";
import { formatAgo, formatDateTime, formatTime } from "./format.ts";
import { Machine } from "./Machine.tsx";
import { useNow } from "./remote.ts";
import { askToMessage, haptic } from "./telegram.ts";
import { boardPhase, ticketsFrom, type BoardPhase, type Ticket } from "./ticket.ts";
import { TicketStrip } from "./TicketStrip.tsx";
import { ErrorView, Group, PageHeader, Section, Skeleton, type BearPose } from "./ui.tsx";
import { useQueue } from "./useQueue.ts";

const HEADLINE: Record<BoardPhase, { title: string; bear: BearPose }> = {
  calling: { title: "叫號中", bear: "ramen" },
  opening: { title: "快開始叫號了", bear: "crown" },
  break: { title: "這場叫完了", bear: "sleep" },
  closed: { title: "今天還沒叫號", bear: "sleep" },
  offline: { title: "看板連不上", bear: "confused" },
};

/** Tickets called per hour across this session's readings, or null before there is a span to measure. */
function perHour(points: Point[]): number | null {
  const minutes = points.map((p) => p[1]);
  const numbers = points.map((p) => p[0]);
  const span = Math.max(...minutes) - Math.min(...minutes);
  return points.length >= 2 && span > 0 ? ((Math.max(...numbers) - Math.min(...numbers)) / span) * 60 : null;
}

/** One line while calling: this refreshes live, and a line wrapping in and out would shift the whole page. */
function subtitle(phase: BoardPhase, reading: QueueReading | null): string {
  if (!reading) return "店家看板沒回應，等等再試";
  if (phase === "closed") return `上次是 ${formatDateTime(reading.changedAt)}，叫到 ${reading.number} 號`;
  if (phase === "opening") return "看板歸零了，等第一號";
  return `${formatAgo(reading.changedAt)}換號`;
}

export function Queue({ active }: { active: boolean }) {
  const { data, error, reload, lookup, setLookup } = useQueue(active);
  const now = useNow(15_000);
  const [failure, setFailure] = useState<{ target: number; message: string } | null>(null);

  if (!data) return error ? <ErrorView error={error} onRetry={reload} /> : <QueueSkeleton />;

  const { reading, today, accuracy } = data;
  const phase = boardPhase(reading, now);
  const tickets = ticketsFrom(data, lookup, now);
  const { title, bear } = HEADLINE[phase];
  const pace = perHour(today);

  async function subscribe(target: number) {
    setFailure(null);
    const attempt = () => call("subscribe", { target: String(target) });
    try {
      try {
        await attempt();
      } catch (cause) {
        if (!(cause instanceof ApiError && cause.code === "CANNOT_MESSAGE" && (await askToMessage()))) throw cause;
        await attempt();
      }
      haptic("success");
      // The looked-up ticket stays until its subscription is there to take its place.
      if (await reload()) setLookup(null);
    } catch (cause) {
      setFailure({ target, message: toApiError(cause).message });
    }
  }

  async function dismiss({ target, subscription }: Ticket) {
    setFailure(null);
    if (!subscription) return setLookup(null);
    try {
      await call("unsubscribe", { chatId: subscription.chatId });
      await reload();
    } catch (cause) {
      setFailure({ target, message: toApiError(cause).message });
    }
  }

  return (
    <>
      <PageHeader title={title} bear={bear}>
        {error && reading ? <span className="text-danger">連線不穩，這是 {formatTime(data.fetchedAt)} 的資料</span> : subtitle(phase, reading)}
      </PageHeader>
      <Machine reading={reading} phase={phase} onLookup={setLookup} />
      <TicketStrip tickets={tickets} failure={failure} onSubscribe={subscribe} onDismiss={dismiss} />

      {(phase === "calling" || phase === "break") && today.length >= 2 && (
        <Section title="這場的叫號曲線" aside={pace && `每小時約 ${Math.round(pace)} 號`}>
          <Group className="px-4 pb-3 pt-4">
            <QueueChart points={today} tickets={tickets} now={now} />
          </Group>
        </Section>
      )}

      {accuracy && <AccuracyNote accuracy={accuracy} />}
    </>
  );
}

function AccuracyNote({ accuracy }: { accuracy: Accuracy }) {
  const typical = accuracy.medianAbsErrorMinutes.toFixed(1);
  return (
    <Group className="mt-7">
      <details className="group">
        <summary className="row-tap flex min-h-[56px] cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className="flex-1 text-[17px] font-medium">預測準不準？</span>
          <span className="text-[15px] text-hint">
            通常差 <span className="num font-semibold text-fg">{typical}</span> 分鐘
          </span>
          <svg className="text-hint transition-transform duration-200 group-open:rotate-90" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </summary>
        <div className="flex flex-col gap-2 px-4 pb-4 text-[15px] leading-relaxed text-hint">
          <p>
            一半的預測跟實際叫到的時間差不到 {typical} 分鐘，{Math.round(accuracy.within10MinutesRate * 100)}% 差不到 10 分鐘。
          </p>
          <p>算法是拿過去 {accuracy.dayCount} 天的叫號紀錄，假裝回到當時、只用那時候看得到的資料來預測，再跟後來真正叫到的時間對答案。</p>
        </div>
      </details>
    </Group>
  );
}

function QueueSkeleton() {
  return (
    <div role="status" aria-label="正在讀看板">
      <PageHeader title="看看叫到幾號" bear="ramen">正在讀看板…</PageHeader>
      <div className="machine h-[268px]" />
      <Skeleton className="mt-7 h-[240px] rounded-[22px]" />
    </div>
  );
}
