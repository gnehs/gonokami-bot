import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { ChatSummary } from "../../src/lib/api-types.ts";
import { retroYear } from "../../src/lib/retro.ts";
import { taipeiParts } from "../../src/lib/time.ts";
import { call } from "./api.ts";
import { Polls } from "./Polls.tsx";
import { Queue } from "./Queue.tsx";
import { Retro } from "./Retro.tsx";
import { useSlideToSelectTab } from "./gestures.ts";
import { useRemote } from "./remote.ts";
import { haptic, openedFromGroup } from "./telegram.ts";
import { Empty, ErrorView, Spinner } from "./ui.tsx";

type Tab = "polls" | "queue" | "retro";

// Filled glyphs; evenodd cuts the inner shape out so it shows the glass behind.
const ICONS: Record<Tab, ReactNode> = {
  polls: <path fillRule="evenodd" d="M6.5 3h11A3.5 3.5 0 0 1 21 6.5v11a3.5 3.5 0 0 1-3.5 3.5h-11A3.5 3.5 0 0 1 3 17.5v-11A3.5 3.5 0 0 1 6.5 3zM7.2 12.6l1.4-1.4 2 2 4.9-4.9 1.4 1.4-6.3 6.3z" />,
  queue: <path fillRule="evenodd" d="M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19zM11 7h2v4.6l3 1.8-1 1.7-4-2.4z" />,
  retro: <path d="M12 2.8l2.8 5.7 6.3.9-4.5 4.4 1 6.3L12 17.1l-5.6 3 1-6.3-4.5-4.4 6.3-.9z" strokeLinejoin="round" />,
};

const chatLabel = (chat: ChatSummary, userId: number) => (chat.id === userId ? "私訊" : chat.title);

/** A group's button promises poll records; otherwise whoever opens this while the shop is calling wants the board. */
function firstTab(): Tab {
  const { weekday, minuteOfDay } = taipeiParts(Date.now());
  const shopOpen = [5, 6, 0].includes(weekday) && minuteOfDay >= 10 * 60 && minuteOfDay < 22 * 60;
  return shopOpen && !openedFromGroup() ? "queue" : "polls";
}

export function App() {
  const me = useRemote(() => call("me", {}), "me");
  const [tab, setTab] = useState<Tab>(firstTab);
  const [visited, setVisited] = useState<Set<Tab>>(new Set([tab]));
  const [pickedChat, setPickedChat] = useState<number | null>(null);

  const scrolls = useRef<Partial<Record<Tab, number>>>({});
  const select = (next: Tab) => {
    if (next === tab) {
      scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    scrolls.current[tab] = scrollY;
    haptic("select");
    setVisited((v) => new Set(v).add(next));
    setTab(next);
  };
  // The tabs share the page's scroll; each gets its own place back.
  useLayoutEffect(() => {
    scrollTo({ top: scrolls.current[tab] ?? 0, behavior: "instant" });
  }, [tab]);

  const tabs: { id: Tab; label: string }[] = [
    { id: "queue", label: "叫號" },
    { id: "polls", label: "投票紀錄" },
    ...(retroYear(Date.now()) !== null ? [{ id: "retro" as const, label: "年度回顧" }] : []),
  ];
  const activeIndex = tabs.findIndex((t) => t.id === tab);
  const slide = useSlideToSelectTab<HTMLDivElement>(activeIndex, (index) => select(tabs[index].id));

  const chats = me.data?.chats ?? [];
  const chat = chats.find((c) => c.id === (pickedChat ?? me.data?.startChatId)) ?? chats[0];
  const needsChat = tab !== "queue";
  const showChats = needsChat && chats.length > 1;

  return (
    <div className="mx-auto max-w-xl">
      {showChats && (
        <ChatPicker
          chats={chats}
          selected={chat.id}
          userId={me.data!.user.id}
          onSelect={(id) => {
            scrolls.current = { queue: scrolls.current.queue };
            scrollTo(0, 0);
            haptic("select");
            setPickedChat(id);
          }}
        />
      )}

      <main
        className="px-4"
        style={{
          paddingTop: showChats ? 0 : "calc(var(--safe-top) + 0.5rem)",
          paddingBottom: "calc(6.5rem + var(--safe-bottom))",
        }}
      >
        <Pane active={tab === "queue"} show={visited.has("queue")}>
          <Queue active={tab === "queue"} />
        </Pane>
        {needsChat && me.loading && <Spinner />}
        {needsChat && me.error && <ErrorView error={me.error} onRetry={me.reload} />}
        {needsChat && me.data && !chat && (
          <Empty bear="hello" title="還沒有可以看的群組">
            先把榮勾絲揪拉進五之神群組，或是私訊他一下，這裡就會有東西了。
          </Empty>
        )}
        {me.data && chat && (
          <>
            <Pane active={tab === "polls"} show={visited.has("polls")}>
              <Polls key={chat.id} chatId={chat.id} userName={me.data.user.name} active={tab === "polls"} />
            </Pane>
            <Pane active={tab === "retro"} show={visited.has("retro")}>
              <div className="mt-1">
                <Retro chatId={chat.id} title={chatLabel(chat, me.data.user.id)} />
              </div>
            </Pane>
          </>
        )}
      </main>

      <nav
        aria-label="主選單"
        className="fixed inset-x-0 bottom-0 z-20 px-3"
        style={{ paddingBottom: "calc(var(--safe-bottom) + 0.5rem)", paddingLeft: "calc(var(--safe-left) + 0.75rem)", paddingRight: "calc(var(--safe-right) + 0.75rem)" }}
      >
        <div
          ref={slide.ref}
          {...slide.handlers}
          className="glass relative mx-auto flex max-w-full touch-pan-y select-none rounded-full p-1.5"
          // About 100px a tab, so the bar grows when the recap tab appears instead of stretching two tabs wide.
          style={{ width: `calc(${tabs.length} * 6.25rem + 0.75rem)` }}
        >
          <span
            aria-hidden="true"
            data-slide-indicator=""
            className="tab-capsule absolute inset-y-1.5 left-1.5 rounded-full"
            style={{ width: `calc((100% - 0.75rem) / ${tabs.length})`, transform: `translateX(${activeIndex * 100}%)` }}
          />
          {tabs.map((t) => {
            const active = t.id === tab;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => select(t.id)}
                className="relative flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold"
                style={{ color: active ? "var(--accent)" : "var(--fg)" }}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  {ICONS[t.id]}
                </svg>
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function ChatPicker({ chats, selected, userId, onSelect }: { chats: ChatSummary[]; selected: number; userId: number; onSelect: (id: number) => void }) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [selected]);
  return (
    <nav aria-label="切換群組" className="sticky top-0 z-10 bg-bg" style={{ paddingTop: "var(--safe-top)" }}>
      <div className="overflow-x-auto px-4 py-2 [scrollbar-width:none]">
        <div className="inline-flex gap-0.5 rounded-full bg-fill p-[3px]">
          {chats.map((chat) => (
            <button
              key={chat.id}
              ref={chat.id === selected ? current : undefined}
              type="button"
              aria-pressed={chat.id === selected}
              onClick={() => chat.id !== selected && onSelect(chat.id)}
              className="segment min-h-[38px] max-w-[12rem] shrink-0 truncate rounded-full px-4 text-[15px] font-semibold"
            >
              {chatLabel(chat, userId)}
            </button>
          ))}
        </div>
      </div>
    </nav>
  );
}

function Pane({ active, show, children }: { active: boolean; show: boolean; children: ReactNode }) {
  if (!show) return null;
  return <div hidden={!active}>{children}</div>;
}
