"use client";

// The Alerts page. Two clearly separate sources on their own tabs: the alerts the server stored from real model runs
// (StoredAlerts, with the live strip and the rain watch) and a real past flood played again (AlertsWeek). Never mixed.

import React, { useEffect, useState } from "react";
import { Activity, FlaskConical } from "lucide-react";
import { AlertsHero } from "./AlertArt";
import { AlertsWeek } from "./AlertsWeek";
import { StoredAlerts } from "./StoredAlerts";

type View = "map" | "shelters";

interface Props {
  bn: boolean;
  /** Opens the district report (the same dialog as the map's). */
  onOpenReport: (pcode: string, name: string) => void;
  onNavigate: (view: View) => void;
  /** Announcements, shown under the page header. */
  children?: React.ReactNode;
}

type Source = "stored" | "scenario";

/** Real forecasts open first. The simulated scenario opens when asked for: ?source=scenario. */
export function WarningsPage({ bn, onOpenReport, onNavigate, children }: Props) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const [source, setSource] = useState<Source>("stored");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("source") === "scenario") setSource("scenario");
  }, []);

  const choose = (next: Source) => {
    setSource(next);
    const url = new URL(window.location.href);
    url.searchParams.set("source", next);
    window.history.replaceState(window.history.state, "", url);
  };

  const tab = (id: Source, label: string, Icon: typeof Activity) => (
    <button
      type="button"
      role="tab"
      aria-selected={source === id}
      onClick={() => choose(id)}
      className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[14px] font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-rk-brand sm:px-5 ${source === id ? "bg-rk-forest text-white shadow-sm" : "text-rk-forest hover:bg-rk-secondary"}`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  );
  const tabs = (
    <div role="tablist" aria-label={tr("Where the alerts come from", "সতর্কবার্তা কোথা থেকে আসছে")} className="inline-flex rounded-full border border-rk-line bg-white p-1 shadow-xs">
      {tab("stored", tr("Real forecasts", "আসল পূর্বাভাস"), Activity)}
      {tab("scenario", tr("Simulated scenario", "সিমুলেটেড পরিস্থিতি"), FlaskConical)}
    </div>
  );

  return (
    <div className="space-y-4">
      <AlertsHero bn={bn} />
      {children}
      {source === "stored"
        ? <StoredAlerts bn={bn} onOpenReport={onOpenReport} onUseScenario={() => choose("scenario")} tabs={tabs} />
        : <AlertsWeek bn={bn} onNavigate={onNavigate} tabs={tabs} />}
    </div>
  );
}
