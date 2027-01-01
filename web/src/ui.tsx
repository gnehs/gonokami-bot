import { useState, type ReactNode } from "react";
import type { ApiError } from "./api.ts";

/** A page's first line, with the bear standing behind whatever comes right below it. */
export function PageHeader({ title, bear, children }: { title: string; bear: BearPose; children: ReactNode }) {
  return (
    <header className="flex items-end gap-2 px-1 pt-3">
      <div className="min-w-0 flex-1 pb-4">
        <h1 className="break-words text-[28px] font-bold leading-tight">{title}</h1>
        <p className="mt-1 text-balance text-[15px] leading-snug text-hint">{children}</p>
      </div>
      <span className="bear-behind" data-pose={bear}>
        <Bear pose={bear} size={124} />
      </span>
    </header>
  );
}

/** A still block holding the place of content on its way. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-2 flex items-baseline justify-between gap-3 px-4">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        {aside && <div className="shrink-0 text-[15px] text-hint">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** An inset grouped card, the container every Wallet list lives in. */
export function Group({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`overflow-hidden rounded-[22px] bg-card ${className}`}>{children}</div>;
}

type RowProps = {
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
};

/** A grouped-list row; consecutive rows get a hairline that starts past the icon. */
export function Row({ icon, title, subtitle, value, onClick }: RowProps) {
  const body = (
    <>
      <span className="mr-3">{icon}</span>
      <span className="row-body mr-4 flex min-h-[64px] min-w-0 flex-1 flex-col justify-center py-2.5">
        <span className="flex items-center gap-3">
          <span className="min-w-0 flex-1 break-words text-[17px] font-medium leading-snug">{title}</span>
          {value !== undefined && <span className="num shrink-0 text-[17px] font-semibold leading-snug">{value}</span>}
        </span>
        {/* Under both columns, so a long line gets the row's full width. */}
        {subtitle && <span className="mt-0.5 block break-words text-[15px] leading-snug text-hint">{subtitle}</span>}
      </span>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="row row-tap flex w-full items-center pl-4 text-left">
      {body}
    </button>
  ) : (
    <div className="row flex w-full items-center pl-4">{body}</div>
  );
}

export function Spinner({ label = "載入中…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-[15px] text-hint" role="status">
      <svg className="animate-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
        <path d="M12 3a9 9 0 1 0 9 9" />
      </svg>
      {label}
    </div>
  );
}

export type BearPose = "hello" | "sleep" | "ramen" | "confused" | "crown";

/** The 榮勾絲揪 mascot from /bear/<pose>.webp; if it fails to load, a 🐻 in a soft circle stands in. */
export function Bear({ pose, size = 48 }: { pose: BearPose; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full bg-fill" style={{ width: size, height: size, fontSize: size * 0.55 }}>
        🐻
      </span>
    );
  }
  return (
    <img
      src={`${import.meta.env.BASE_URL}bear/${pose}.webp`}
      alt=""
      width={size}
      height={size}
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="shrink-0 select-none object-contain"
      style={{ width: size, height: size }}
    />
  );
}

type EmptyProps = { title: string; children?: ReactNode } & ({ emoji: string } | { bear: BearPose });

export function Empty(props: EmptyProps) {
  return (
    <div className="flex flex-col items-center px-8 py-14 text-center">
      {"bear" in props ? (
        <Bear pose={props.bear} size={96} />
      ) : (
        <div className="flex size-20 items-center justify-center rounded-full bg-card text-[40px]" aria-hidden="true">
          {props.emoji}
        </div>
      )}
      <p className="mt-4 text-[20px] font-bold">{props.title}</p>
      {props.children && <div className="mt-1.5 text-[15px] leading-relaxed text-hint">{props.children}</div>}
    </div>
  );
}

export function ErrorView({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  if (error.code === "NOT_MEMBER") {
    return (
      <Empty bear="confused" title="你不在這個群組裡">
        榮勾絲揪不能偷偷給你看，先加入這個群組再來吧。
      </Empty>
    );
  }
  return (
    <Empty bear="confused" title="哎呀，出了點狀況">
      <p>{error.message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="press mt-5 rounded-full bg-accent-plate px-7 py-3 text-[17px] font-semibold text-white">
          再試一次
        </button>
      )}
    </Empty>
  );
}

/** A profile photo, or the name's first character on a plain plate when there is none. */
export function Avatar({ name, photo, size = 40 }: { name: string; photo: string | null | undefined; size?: number }) {
  if (!photo) {
    return (
      <span
        aria-hidden="true"
        className="initial flex shrink-0 items-center justify-center rounded-full font-semibold"
        style={{ width: size, height: size, fontSize: size * 0.46 }}
      >
        {Array.from(name)[0] ?? "?"}
      </span>
    );
  }
  return (
    <img
      src={photo}
      alt=""
      width={size}
      height={size}
      draggable={false}
      className="shrink-0 select-none rounded-full bg-fill object-cover"
      style={{ width: size, height: size }}
    />
  );
}

/** Up to `max` overlapping faces, people with a photo first, each ringed in the card color so the overlap reads. */
export function AvatarStack({
  people,
  photoOf,
  max = 3,
  size = 22,
}: {
  people: { userId: number; name: string }[];
  photoOf: (userId: number) => string | null | undefined;
  max?: number;
  size?: number;
}) {
  if (people.length === 0) return null;
  // Stable sort: within each group the original order (most people first) is kept.
  const shown = [...people].sort((a, b) => Number(Boolean(photoOf(b.userId))) - Number(Boolean(photoOf(a.userId)))).slice(0, max);
  return (
    <span className="inline-flex items-center" aria-hidden="true">
      {shown.map((person, index) => (
        <span
          key={person.userId}
          className="rounded-full ring-2 ring-[var(--card)]"
          style={{ marginLeft: index ? -size * 0.32 : 0, zIndex: max - index }}
        >
          <Avatar name={person.name} photo={photoOf(person.userId)} size={size} />
        </span>
      ))}
    </span>
  );
}
