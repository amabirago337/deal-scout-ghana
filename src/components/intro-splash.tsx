import { useEffect, useRef, useState } from "react";
import { COIN_DOTS, DROP_REST_Y } from "./logo";

/**
 * Cinematic intro that plays when the site is first opened (home page, once per browser session).
 *
 * Timeline (all driven by CSS, see styles.css): the coin of dots builds from the centre out, the
 * gold dot drops out and bounces, "every pesewa" rises letter by letter, then the screen closes
 * like an iris onto the page that has been loading underneath.
 *
 * Behaviour:
 * - Server-rendered, so there is no flash of the page before it. An inline script in <head>
 *   (see __root.tsx) sets data-splash="skip" before first paint for returning visitors and for
 *   any page other than "/", which hides it with CSS.
 * - Exit waits for hydration: it closes at the end of the animation, or as soon as the page is
 *   interactive if that is later. A CSS safety net hides it after 12s even if JavaScript fails.
 * - Skip button and Escape key. prefers-reduced-motion gets a short fade instead.
 */
export const SPLASH_FLAG = "ep-splash-seen";
const FULL_MS = 4700;
const REDUCED_MS = 1400;

const WORD = "every pesewa";

export function IntroSplash() {
  const [phase, setPhase] = useState<"play" | "exit" | "gone">("play");
  const timer = useRef<number | undefined>(undefined);
  const reduced = useRef(false);

  const exit = () => {
    window.clearTimeout(timer.current);
    try {
      sessionStorage.setItem(SPLASH_FLAG, "1");
    } catch {
      /* private mode: the splash simply plays again next visit */
    }
    setPhase((p) => (p === "play" ? "exit" : p));
    timer.current = window.setTimeout(() => setPhase("gone"), reduced.current ? 500 : 950);
  };

  useEffect(() => {
    if (document.documentElement.dataset.splash === "skip") {
      setPhase("gone");
      return;
    }
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const total = reduced.current ? REDUCED_MS : FULL_MS;
    // performance.now() counts from navigation start, so slow hydration shortens the wait.
    timer.current = window.setTimeout(exit, Math.max(0, total - performance.now()));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && exit();
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      id="ep-splash"
      className={phase === "exit" ? "ep-exit" : undefined}
      role="status"
      aria-label="Every Pesewa is loading"
    >
      <svg className="ep-mark" viewBox="0 0 132 160" aria-hidden="true">
        {COIN_DOTS.map((p) => (
          <circle
            key={`${p.x}-${p.y}`}
            className="ep-dot"
            cx={p.x}
            cy={p.y}
            r={4.7}
            fill="currentColor"
            style={{ ["--d" as string]: p.d }}
          />
        ))}
        <circle className="ep-ripple" cx={66} cy={DROP_REST_Y} r={5.6} />
        <circle className="ep-gold" cx={66} cy={DROP_REST_Y} r={5.6} />
      </svg>
      <div className="ep-word" aria-hidden="true">
        {WORD.split("").map((ch, i) => (
          <span className="ep-ch" key={i}>
            <span className="ep-ci" style={{ ["--i" as string]: i }}>
              {ch === " " ? "\u00a0" : ch}
            </span>
          </span>
        ))}
      </div>
      <div className="ep-rule" aria-hidden="true" />
      <p className="ep-tag">Compare first. Then buy smart.</p>
      <button type="button" className="ep-skip" onClick={exit}>
        Skip
      </button>
    </div>
  );
}
