"use client";

import { useEffect, useRef } from "react";

export default function RocketTeaser({ className }: { className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const sync = () => {
      if (visible && !reduced.matches) v.play().catch(() => {});
      else v.pause();
    };
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        sync();
      },
      { threshold: 0.25 },
    );
    io.observe(v);
    reduced.addEventListener("change", sync);
    return () => {
      io.disconnect();
      reduced.removeEventListener("change", sync);
    };
  }, []);

  return (
    <video ref={ref} className={className} poster="/rocket/poster.jpg" width={480} height={600} muted loop playsInline preload="none" aria-hidden="true">
      <source src="/rocket/clip.webm" type="video/webm" />
      <source src="/rocket/clip.mp4" type="video/mp4" />
    </video>
  );
}
