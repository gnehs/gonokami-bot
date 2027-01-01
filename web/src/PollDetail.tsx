import { useEffect, useRef } from "react";
import type { PollSummary, PollVoter } from "../../src/lib/api-types.ts";
import { formatDateTime } from "./format.ts";
import { useSwipeBack } from "./gestures.ts";
import { nativeBackButton } from "./telegram.ts";
import { Avatar, Group, Row, Section } from "./ui.tsx";

/** Items somebody ordered, in menu order. */
export const itemsOf = (poll: PollSummary) => Object.entries(poll.tally.items).filter(([, count]) => count > 0);

type Props = { poll: PollSummary; photoOf: (userId: number) => string | null | undefined; open: boolean; onClose: () => void };

export function PollDetail({ poll, photoOf, open, onClose }: Props) {
  const native = nativeBackButton();
  useEffect(() => {
    if (!native || !open) return;
    native.show();
    native.onClick(onClose);
    return () => {
      native.offClick(onClose);
      native.hide();
    };
  }, [native, open, onClose]);

  const swipe = useSwipeBack<HTMLDialogElement>(onClose);
  useEffect(() => {
    const dialog = swipe.ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, [swipe.ref]);

  const items = itemsOf(poll);
  const going = poll.voters.filter((voter) => voter.people > 0);
  const skipping = poll.voters.filter((voter) => voter.people === 0);
  const voterRows = (voters: PollVoter[]) => (
    <Group>
      {voters.map((voter) => (
        <Row
          key={voter.userId}
          icon={<Avatar name={voter.name} photo={photoOf(voter.userId)} />}
          title={voter.name}
          subtitle={voter.choices.join("、")}
          value={voter.people > 0 ? `${voter.people} 人` : undefined}
        />
      ))}
    </Group>
  );

  return (
    <dialog
      ref={swipe.ref}
      {...swipe.handlers}
      aria-labelledby="poll-title"
      data-open={open}
      // Esc would close at once; this lets the page slide out first.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="sheet"
    >
      <div
        className="mx-auto max-w-xl"
        style={{
          paddingTop: "calc(var(--safe-top) + 0.75rem)",
          paddingBottom: "calc(var(--safe-bottom) + 2rem)",
          paddingLeft: "calc(var(--safe-left) + 1rem)",
          paddingRight: "calc(var(--safe-right) + 1rem)",
        }}
      >
        {!native && (
          <button type="button" onClick={onClose} aria-label="返回投票紀錄" className="press glass mb-4 flex size-11 items-center justify-center rounded-full">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}

        <div className="px-1">
          <h1 id="poll-title" className="break-words text-[28px] font-bold leading-tight">{poll.question}</h1>
          <p className="mt-1 text-[15px] text-hint">
            {!poll.isClosed && <span className="mr-2 font-semibold text-up">進行中</span>}
            {formatDateTime(poll.createdAt)}
          </p>
        </div>

        {items.length > 0 && <OrderSlip items={items} people={poll.tally.people} />}

        {going.length > 0 && (
          <Section title="要ㄘ的人" aside={`${poll.tally.people} 人`}>
            {voterRows(going)}
          </Section>
        )}
        {skipping.length > 0 && (
          <Section title="這次不ㄘ" aside={`${skipping.length} 人`}>
            {voterRows(skipping)}
          </Section>
        )}
        {poll.voters.length === 0 && <p className="py-14 text-center text-[17px] text-hint">還沒有人投票</p>}
      </div>
    </dialog>
  );
}

/** What to read out at the counter. */
function OrderSlip({ items, people }: { items: [string, number][]; people: number }) {
  return (
    <section className="slip mt-5" aria-label="點餐單">
      <dl>
        {items.map(([item, count]) => (
          <div key={item} className="slip-line">
            <dt>{item}</dt>
            <dd className="num">{count}</dd>
          </div>
        ))}
        <div className="slip-line slip-total">
          <dt>一共</dt>
          <dd className="num">{people}</dd>
        </div>
      </dl>
    </section>
  );
}
