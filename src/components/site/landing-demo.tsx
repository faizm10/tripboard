"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

/**
 * The product demo: a silent loop that loads and plays only while it is on
 * screen. A pause the visitor chose sticks, and under reduced motion nothing
 * plays until they press play.
 */
export function LandingDemo() {
  const video = useRef<HTMLVideoElement>(null);
  const autoplay = useRef(true);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) autoplay.current = false;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) element.pause();
        else if (autoplay.current) element.play().catch(() => {});
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function toggle() {
    const element = video.current;
    if (!element) return;
    autoplay.current = element.paused;
    if (element.paused) element.play().catch(() => {});
    else element.pause();
  }

  return (
    <section className="lp-demo" id="demo" aria-labelledby="lp-demo-title">
      <header className="lp-head">
        <p className="eyebrow">See it work</p>
        <h2 id="lp-demo-title">
          From the group chat to a plan. <span>In 36 seconds.</span>
        </h2>
      </header>
      <div className="lp-demo-frame">
        <video
          ref={video}
          src="/media/tripboard-demo.mp4"
          poster="/media/tripboard-demo.jpg"
          width={1600}
          height={900}
          muted
          loop
          playsInline
          preload="none"
          aria-label="Silent demo: a Lisbon trip goes from a group chat to a Tripboard map, a booking files itself, Claude drafts dinners for approval, and the costs are split four ways."
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        <button type="button" onClick={toggle} aria-label={playing ? "Pause the demo" : "Play the demo"}>
          {playing ? <Pause aria-hidden="true" size={18} /> : <Play aria-hidden="true" size={18} />}
        </button>
      </div>
    </section>
  );
}
