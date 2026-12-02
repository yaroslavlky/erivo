import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const events = [
  ["text-error", "liveCheckout"],
  ["text-error", "liveGateway"],
  ["text-warning", "liveCart"],
  ["text-error", "liveTimeout"],
  ["text-error", "liveInvariant"],
  ["text-error", "liveRetry"],
] as const;

export function LiveFeed() {
  const { t } = useTranslation();
  const [last, setLast] = useState(2);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const interval = window.setInterval(() => setLast(index => index + 1), 2600);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <ul id="live" className="space-y-1.5">
      {[last, last - 1, last - 2].map(index => {
        const [color, message] = events[index % events.length];
        return (
          <li key={index} className="live-row flex items-center gap-2 truncate">
            <span className={`${color} shrink-0`}>●</span>
            <span className="truncate text-base-content/80">{t(message)}</span>
          </li>
        );
      })}
    </ul>
  );
}
