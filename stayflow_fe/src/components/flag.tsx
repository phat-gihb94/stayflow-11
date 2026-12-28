import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Cờ vẽ bằng SVG, vì Windows không hiện được cờ dạng emoji.
const star = (cx: number, cy: number, r: number, turn = 0) => Array.from({ length: 10 }, (_, i) => { const a = (i * 36 - 90 + turn) * Math.PI / 180, q = i % 2 ? r * 0.382 : r; return `${(cx + q * Math.cos(a)).toFixed(2)},${(cy + q * Math.sin(a)).toFixed(2)}`; }).join(" ");
const trigram = (x: number, y: number, turn: number, rows: string) => <g transform={`translate(${x} ${y}) rotate(${turn})`} stroke="#111" strokeWidth="1">{[...rows].map((c, i) => <path key={i} d={c === "1" ? `M-3 ${(i - 1) * 1.5}h6` : `M-3 ${(i - 1) * 1.5}h2.7M.3 ${(i - 1) * 1.5}h2.7`} />)}</g>;
const flags: Record<string, ReactNode> = {
  VN: <><path fill="#da251d" d="M0 0h30v20H0z" /><polygon fill="#ff0" points={star(15, 10.4, 6)} /></>,
  CN: <><path fill="#ee1c25" d="M0 0h30v20H0z" /><polygon fill="#ff0" points={star(5, 5, 3)} />{[[10, 2, 23], [12, 4, 46], [12, 7, 70], [10, 9, 21]].map(([x, y, t]) => <polygon key={y} fill="#ff0" points={star(x, y, 1, t)} />)}</>,
  RU: <><path fill="#fff" d="M0 0h30v7H0z" /><path fill="#0039a6" d="M0 6.670h30v7H0z" /><path fill="#d52b1e" d="M0 13.330h30V20H0z" /></>,
  ES: <><path fill="#aa151b" d="M0 0h30v20H0z" /><path fill="#f1bf00" d="M0 5h30v10H0z" /><path fill="#aa151b" d="M7.500 7.500h4v3.500a2 2 0 0 1-4 0zM8 5.900h3v1.100H8z" /><path fill="#fff" d="M9.700 8h1.300v1.700H9.700zM8 9.900h1.500v1.500H8z" /><path stroke="#999" strokeWidth=".7" d="M6.600 7.500V13M12.400 7.500V13" /></>,
  GB: <><path fill="#012169" d="M0 0h30v20H0z" /><path stroke="#fff" strokeWidth="4" d="m0 0 30 20M30 0 0 20" /><path stroke="#c8102e" strokeWidth="1.500" d="m0 0 30 20M30 0 0 20" /><path stroke="#fff" strokeWidth="6.600" d="M15 0v20M0 10h30" /><path stroke="#c8102e" strokeWidth="4" d="M15 0v20M0 10h30" /></>,
  KR: <><path fill="#fff" d="M0 0h30v20H0z" /><g transform="rotate(33.700 15 10)"><circle cx="15" cy="10" r="5" fill="#0047a0" /><path fill="#cd2e3a" d="M10 10a5 5 0 0 1 10 0 2.500 2.500 0 0 1-5 0 2.500 2.500 0 0 0-5 0z" /></g>{trigram(6.700, 4.500, -56.300, "111")}{trigram(23.300, 4.500, 56.300, "010")}{trigram(6.700, 15.500, 56.300, "101")}{trigram(23.300, 15.500, -56.300, "000")}</>,
};
export const Flag = ({ country, className }: { country: string; className?: string }) => <svg viewBox="0 0 30 20" aria-hidden className={cn("h-4 w-6 shrink-0 overflow-hidden rounded-[3px] ring-1 ring-black/15 dark:ring-white/20", className)}>{flags[country]}</svg>;
