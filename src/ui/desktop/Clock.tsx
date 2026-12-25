import { useEffect, useState } from "react";

const DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** Wall-clock time for the person at the desk. The kernel only knows ticks. */
export function Clock({ className }: { className?: string | undefined }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), 60_000 - (Date.now() % 60_000) + 50);
    return () => window.clearTimeout(timer);
  }, [now]);

  return (
    <time className={className} dateTime={now.toISOString()}>
      <span>{DAY.format(now)}</span> <span>{TIME.format(now)}</span>
    </time>
  );
}
