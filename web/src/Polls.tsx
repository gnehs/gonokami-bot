import { useCallback, useEffect, useRef, useState } from "react";
import type { PollSummary } from "../../src/lib/api-types.ts";
import { useAvatars } from "./avatars.ts";
import { formatDay, formatMonth, formatPosted } from "./format.ts";
import { itemsOf, PollDetail } from "./PollDetail.tsx";
import { byMonth } from "./pollPages.ts";
import { AvatarStack, Empty, ErrorView, Group, PageHeader, Row, Section, Skeleton, Spinner } from "./ui.tsx";
import { usePolls } from "./usePolls.ts";

/** `open: false` keeps the page mounted while it slides out. */
type Detail = { pollId: string; open: boolean } | null;

const CLOSE_MS = 260;

export function Polls({ chatId, userName, active }: { chatId: number; userName: string; active: boolean }) {
  const { pages, error, loadingMore, refresh, loadMore } = usePolls(chatId, active);
  const [detail, setDetail] = useState<Detail>(null);

  const closeDetail = useCallback(() => setDetail((d) => d && { ...d, open: false }), []);
  useEffect(() => {
    if (detail?.open !== false) return;
    const timer = setTimeout(() => setDetail(null), CLOSE_MS);
    return () => clearTimeout(timer);
  }, [detail]);

  const sentinel = useRef<HTMLDivElement>(null);
  const canMore = pages !== null && pages.nextBefore !== null && !loadingMore && !error;
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !canMore) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && loadMore(), { rootMargin: "300px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [canMore, loadMore]);

  const polls = pages?.polls ?? [];
  // Every voter, not just the first few: the stack puts people with a photo in front.
  const photoOf = useAvatars(chatId, [...new Set(polls.flatMap((poll) => poll.voters.map((v) => v.userId)))]);

  const firstName = userName.trim().split(/\s+/)[0] || userName;
  const open = polls.filter((poll) => !poll.isClosed);
  const show = (poll: PollSummary) => setDetail({ pollId: poll.id, open: true });
  const shown = detail && polls.find((poll) => poll.id === detail.pollId);

  return (
    <>
      <PageHeader title={`嗨 ${firstName}`} bear="hello">
        {open.length ? "有人在揪了，要跟嗎？" : "今天要ㄘ什麼？怕的是他"}
      </PageHeader>

      {!pages && (error ? <ErrorView error={error} onRetry={refresh} /> : <PollsSkeleton />)}

      {pages && (
        <div className="relative z-[1] flex flex-col gap-3">
          {open.map((poll) => (
            <OpenPoll key={poll.id} poll={poll} photoOf={photoOf} onClick={() => show(poll)} />
          ))}
          {open.length === 0 && (
            <Group className="px-5 py-4">
              <p className="text-[17px] font-semibold">現在沒有人在揪</p>
              <p className="mt-0.5 text-[15px] leading-relaxed text-hint">
                在群組打 <code className="font-semibold text-fg">/voteramen</code> 揪拉麵，<code className="font-semibold text-fg">/vote</code> 揪別的。
              </p>
            </Group>
          )}
        </div>
      )}

      {pages && polls.length === 0 && (
        <Empty bear="sleep" title="這裡還沒有投票">
          揪過的團都會記在這裡。
        </Empty>
      )}

      {byMonth(polls.filter((poll) => poll.isClosed), formatMonth).map(([month, rows]) => (
        <Section key={month} title={month}>
          <Group>
            {rows.map((poll) => (
              <Row
                key={poll.id}
                icon={<DateMark ms={poll.createdAt} />}
                title={poll.question}
                subtitle={itemLine(poll)}
                value={
                  <span className="inline-flex items-center gap-2">
                    <AvatarStack people={poll.voters} photoOf={photoOf} />
                    {poll.tally.people} 人
                  </span>
                }
                onClick={() => show(poll)}
              />
            ))}
          </Group>
        </Section>
      ))}

      {pages && error && <ErrorView error={error} onRetry={refresh} />}
      {loadingMore && <Spinner />}
      {canMore && <div ref={sentinel} className="h-px" />}
      {polls.length > 0 && pages?.nextBefore === null && <p className="py-6 text-center text-[15px] text-hint">已經到底囉，再翻就是考古了</p>}
      {shown && <PollDetail poll={shown} photoOf={photoOf} open={detail.open} onClose={closeDetail} />}
    </>
  );
}

type PhotoOf = (userId: number) => string | null | undefined;

/** The poll people are deciding on right now: who is in, and what to order. */
function OpenPoll({ poll, photoOf, onClick }: { poll: PollSummary; photoOf: PhotoOf; onClick: () => void }) {
  const items = itemsOf(poll);
  return (
    <button type="button" onClick={onClick} className="press w-full rounded-[22px] bg-card p-5 text-left">
      <span className="flex items-center gap-2 text-[15px] text-hint">
        <span className="font-semibold text-up">進行中</span>
        {formatPosted(poll.createdAt)}
      </span>
      <span className="mt-1 block break-words text-[22px] font-bold leading-snug">{poll.question}</span>
      <span className="mt-3 flex items-center justify-between gap-3">
        <span className="num text-[40px] font-bold leading-none">
          {poll.tally.people}
          <span className="ml-1 text-[20px]">人</span>
        </span>
        <AvatarStack people={poll.voters} photoOf={photoOf} max={5} size={34} />
      </span>
      {items.length > 0 && (
        <span className="mt-4 flex gap-2">
          {items.map(([item, count]) => (
            <span key={item} className="min-w-0 flex-1 rounded-2xl bg-fill px-2 py-2.5 text-center">
              <span className="num block text-[22px] font-bold leading-none">{count}</span>
              <span className="mt-1 block truncate text-[13px]">{item}</span>
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

/** "🍜 單點 4　🥚 加蛋 3", breaking only between items. */
const itemLine = (poll: PollSummary) => itemsOf(poll).map(([item, count]) => `${item} ${count}`.replaceAll(" ", "\u00a0")).join("\u3000");

function DateMark({ ms }: { ms: number }) {
  const { day, weekday } = formatDay(ms);
  return (
    <span className="flex w-9 flex-col items-center">
      <span className="num text-[22px] font-semibold leading-none">{day}</span>
      <span className="mt-1 text-[13px] leading-none text-hint">週{weekday}</span>
    </span>
  );
}

function PollsSkeleton() {
  return (
    <div role="status" aria-label="正在翻投票紀錄" className="relative z-[1]">
      <Skeleton className="h-[200px] rounded-[22px]" />
      <Skeleton className="mt-14 h-[400px] rounded-[22px]" />
    </div>
  );
}
