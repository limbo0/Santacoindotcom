import { preload } from "react-dom";

export const SPLASH_POSTER = "/rocket/poster.jpg";

export default function RocketSplash({ displayFont }: { displayFont: string }) {
  preload(SPLASH_POSTER, { as: "image", fetchPriority: "high" });
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-[#0b1230]">
      <div className="anim-drift absolute inset-0 bg-cover bg-center opacity-60" style={{ backgroundImage: `url(${SPLASH_POSTER})` }} />
      <div className="absolute inset-0 bg-gradient-to-b from-[#0b1230]/80 via-[#0b1230]/30 to-[#0b1230]/90" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
        <div style={{ fontFamily: displayFont }} className="anim-glow text-4xl tracking-wide text-[#ffc531]">
          MIDNIGHT ROCKET
        </div>
        <div className="h-2 w-48" />
      </div>
    </div>
  );
}
