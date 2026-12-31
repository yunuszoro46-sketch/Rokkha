import React from "react";
import type { LucideIcon } from "lucide-react";

/** One white card of the Check your safety page: icon, title, optional line under it, optional control on the right. */
export function SafetyCard({ id, icon: Icon, title, sub, aside, testid, className = "", children }: {
  id: string; icon: LucideIcon; title: string; sub?: string; aside?: React.ReactNode; testid?: string; className?: string; children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} data-testid={testid} className={`min-w-0 rounded-2xl border border-rk-line bg-white p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <Icon className="h-7 w-7 shrink-0 text-rk-brand-strong" strokeWidth={1.9} aria-hidden="true" />
          <div className="min-w-0">
            <h2 id={id} className="text-[17px] font-extrabold leading-snug text-rk-forest">{title}</h2>
            {sub && <p className="text-[13px] leading-snug text-rk-muted">{sub}</p>}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
