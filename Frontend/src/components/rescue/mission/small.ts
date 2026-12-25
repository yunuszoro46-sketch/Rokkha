import { toBnNum } from "@/lib/translations";

export const n = (v: number | string, bn: boolean) => (bn ? toBnNum(String(v)) : String(v));
export const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
