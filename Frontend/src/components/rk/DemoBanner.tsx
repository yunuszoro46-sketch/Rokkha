"use client";

import React from "react";
import { FlaskConical, Phone } from "lucide-react";
import { useScenario } from "@/state/scenario";
import { formatDay } from "@/lib/dates";

/**
 * The one line that says the numbers are simulated (MASTER.md §5). Shown under the header on every page in
 * demo mode, never in live mode. Keeps 999 and 1090 in view because Rokkha is not an official warning.
 */
export function DemoBanner({ bn }: { bn: boolean }) {
  const { week } = useScenario();
  if (!week?.simulated) return null;
  const day = formatDay(week.today, bn ? "bn" : "en");
  return (
    <div role="note" className="border-t border-rk-warning-accent/60 bg-rk-warning-soft">
      <p className="mx-auto flex max-w-[1320px] 2xl:max-w-[1480px] flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1 text-rk-small md:px-6 text-rk-warning">
        <span className="inline-flex items-center gap-1.5 font-bold">
          <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
          {bn ? `ডেমো দিন: ${day} (সিমুলেটেড)` : `Demo day: ${day} (simulated)`}
        </span>
        <span className="hidden text-rk-ink md:inline">
          {bn ? "আসল পূর্বাভাস বা সরকারি সতর্কবার্তা নয়।" : "Not a real forecast or an official warning."}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-rk-ink">
          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
          {bn ? (
            <>বিপদে <a className="underline" href="tel:999">৯৯৯</a> · বন্যার তথ্য <a className="underline" href="tel:1090">১০৯০</a></>
          ) : (
            <>In danger <a className="underline" href="tel:999">999</a> · Flood info <a className="underline" href="tel:1090">1090</a></>
          )}
        </span>
      </p>
    </div>
  );
}
