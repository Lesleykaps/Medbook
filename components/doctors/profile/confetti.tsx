"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";

type Piece = {
  id: number;
  x: number; // start x % from center
  y: number; // start y offset
  rot: number;
  size: number;
  color: string;
  dx: number;
  dy: number;
  delay: number;
};

const COLORS = [
  "#2DD4BF",
  "#5EEAD4",
  "#14B8A6",
  "#0EA5A5",
  "#F4F4F5",
  "#A7F3D0",
];

function generate(count = 36): Piece[] {
  const out: Piece[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const dist = 120 + Math.random() * 140;
    out.push({
      id: i,
      x: 0,
      y: 0,
      rot: Math.random() * 360,
      size: 6 + Math.random() * 6,
      color: COLORS[i % COLORS.length]!,
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist - 40, // bias upward
      delay: Math.random() * 0.15,
    });
  }
  return out;
}

export function Confetti({ play, durationMs = 2000 }: { play: boolean; durationMs?: number }) {
  const [pieces, setPieces] = useState<Piece[]>([]);

  useEffect(() => {
    if (!play) return;
    setPieces(generate(36));
    const t = setTimeout(() => setPieces([]), durationMs + 300);
    return () => clearTimeout(t);
  }, [play, durationMs]);

  if (!pieces.length) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute left-1/2 top-1/2">
        {pieces.map((p) => (
          <motion.span
            key={p.id}
            initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.6 }}
            animate={{
              x: p.dx,
              y: p.dy + 200, // gravity drift
              opacity: [1, 1, 0],
              rotate: p.rot + (Math.random() > 0.5 ? 360 : -360),
              scale: 1,
            }}
            transition={{
              duration: durationMs / 1000,
              delay: p.delay,
              ease: [0.16, 0.84, 0.34, 1],
              opacity: { times: [0, 0.7, 1] },
            }}
            style={{
              position: "absolute",
              width: p.size,
              height: p.size * 0.4,
              backgroundColor: p.color,
              borderRadius: 2,
              boxShadow: `0 0 10px ${p.color}55`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
