"use client";

// The Shelters page: the nearest shelters in the Department of Disaster Management's records, and nothing else.
// One map (you, and the shelters numbered nearest first) beside the same numbers as a list.
import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Navigation, Phone } from "lucide-react";
import { getNearestOfficialShelters, SHELTER_CATEGORY, type OfficialShelter, type OfficialShelters as Data } from "@/services/official";

const COUNT = 5;
const FAR_KM = 30;

interface Props {
  lat: number;
  lng: number;
  bn: boolean;
  districtName: string;
  /** Where lat/lng came from, and its readable name, so distances are explained honestly. */
  origin: { source: "district" | "gps" | "saved"; place: string | null };
}

const directions = (s: OfficialShelter) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;

export function OfficialShelters({ lat, lng, bn, districtName, origin }: Props) {
  const tr = (en: string, b: string) => (bn ? b : en);
  const n = (v: number) => v.toLocaleString(bn ? "bn-BD" : "en-GB");
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(0);
  const [noMap, setNoMap] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    let alive = true;
    setData(null);
    setFailed(false);
    setSelected(0);
    getNearestOfficialShelters(lat, lng, COUNT).then((d) => alive && setData(d)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [lat, lng, attempt]);

  useEffect(() => {
    if (!box.current) return;
    try {
      mapRef.current = new maplibregl.Map({
        container: box.current,
        center: [lng, lat],
        zoom: 10,
        attributionControl: { compact: true },
        cooperativeGestures: true, // the page still scrolls when a finger or wheel is over the map
        style: {
          version: 8,
          sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap contributors" } },
          layers: [{ id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.6, "raster-opacity": 0.8 } }],
        },
      });
      mapRef.current.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    } catch {
      setNoMap(true);
    }
    return () => { mapRef.current?.remove(); mapRef.current = null; };
    // The map is made once; the effect below moves it when the place changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const list = data?.status === "ok" ? data.shelters : [];

  // Pins: "You", then 1–5. Shelters that DDM puts on the same spot share one pin ("1·2").
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markers.current.forEach((m) => m.remove());
    markers.current = [];
    const pin = (el: HTMLElement, at: [number, number]) => markers.current.push(new maplibregl.Marker({ element: el }).setLngLat(at).addTo(map));

    const you = document.createElement("div");
    you.setAttribute("role", "img");
    you.className = "rounded-full border-[3px] border-white bg-[#1D4ED8] px-2.5 py-1 text-[13px] font-extrabold text-white shadow-lg";
    you.textContent = origin.source === "district" ? tr("Centre", "কেন্দ্র") : tr("You", "আপনি");

    const spots = new Map<string, number[]>();
    list.forEach((s, i) => spots.set(`${s.lat},${s.lng}`, [...(spots.get(`${s.lat},${s.lng}`) ?? []), i]));
    spots.forEach((ids) => {
      const s = list[ids[0]];
      const on = ids.includes(selected);
      const el = document.createElement("button");
      el.type = "button";
      el.title = s.name ?? tr("Name not recorded", "নাম নথিভুক্ত নেই");
      el.className = `flex min-w-9 h-9 items-center justify-center rounded-full border-[3px] border-white px-2 text-[15px] font-extrabold text-white shadow-lg ${on ? "bg-[#C2410C] ring-4 ring-[#C2410C]/30 z-10" : "bg-[#165B43]"}`;
      el.textContent = ids.map((i) => n(i + 1)).join("·");
      el.onclick = () => setSelected(ids[0]);
      pin(el, [s.lng, s.lat]);
    });
    pin(you, [lng, lat]);

    const bounds = new maplibregl.LngLatBounds([lng, lat], [lng, lat]);
    list.forEach((s) => bounds.extend([s.lng, s.lat]));
    map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, selected, bn, lat, lng, origin.source]);

  const nearest = list[0];
  const from =
    origin.source === "gps" ? tr("your current location", "আপনার বর্তমান অবস্থান")
    : origin.source === "saved" ? tr("your saved place", "আপনার সংরক্ষিত স্থান")
    : tr(`${districtName} centre`, `${districtName} কেন্দ্র`);

  return (
    <section id="shelters" className="w-full space-y-3" data-testid="official-shelters" aria-labelledby="rk-ddm-h">
      <h2 id="rk-ddm-h" className="sr-only">{tr("Government shelter records near this place", "এই জায়গার কাছের সরকারি আশ্রয়কেন্দ্রের তালিকা")}</h2>

      <div role="status" className="rounded-xl border border-rk-line bg-white px-3 py-2 text-[14px] text-rk-ink">
        <span>
          {tr("Distances measured from ", "দূরত্ব মাপা হয়েছে ")}<strong>{from}</strong>
          {origin.source !== "district" && origin.place ? <> ({origin.place})</> : null}
          {origin.source === "district" ? tr(", not your current position.", " থেকে, আপনার অবস্থান থেকে নয়।") : "."}
        </span>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="relative h-[360px] overflow-hidden rounded-2xl border border-rk-line lg:sticky lg:top-20 lg:h-[600px]">
          <div ref={box} className="h-full w-full" aria-label={tr("Map of the nearest government shelters", "কাছের সরকারি আশ্রয়কেন্দ্রের মানচিত্র")} />
          {noMap && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-rk-muted">{tr("The map cannot be shown in this browser. The list still works.", "এই ব্রাউজারে মানচিত্র দেখানো যাচ্ছে না। তালিকা কাজ করবে।")}</p>}
        </div>

        <div className="space-y-2.5">
          {failed || (data && data.status !== "ok") ? (
            <div role="alert" className="rounded-xl border border-rk-line bg-white p-4 text-[14px]">
              <p>{tr("The government list could not be loaded right now. This does not mean there is no shelter near you.", "সরকারি তালিকাটি এখন আনা যায়নি। এর মানে এই নয় যে আপনার কাছে আশ্রয়কেন্দ্র নেই।")}</p>
              <button type="button" onClick={() => setAttempt((a) => a + 1)} className="mt-2 font-bold text-rk-brand-strong underline">{tr("Try again", "আবার চেষ্টা করুন")}</button>
            </div>
          ) : !data ? (
            <p role="status" className="rounded-xl border border-rk-line bg-white p-4 text-[14px] text-rk-muted">{tr("Loading the government list…", "সরকারি তালিকা আনা হচ্ছে…")}</p>
          ) : (
            <>
              {nearest?.distance_km != null && nearest.distance_km > FAR_KM && (
                <p role="note" className="rounded-xl bg-rk-danger-soft p-3 text-[13.5px] font-semibold text-rk-danger">
                  {tr(`The nearest recorded shelter is ${n(nearest.distance_km)} km away. The government list does not cover every district; ask local officials or call 999.`, `সবচেয়ে কাছের নথিভুক্ত আশ্রয়কেন্দ্র ${n(nearest.distance_km)} কিমি দূরে। সরকারি তালিকায় সব জেলা নেই; স্থানীয় কর্মকর্তাদের জিজ্ঞেস করুন বা ৯৯৯-এ কল করুন।`)}
                </p>
              )}
              <ul className="space-y-2.5">
                {list.map((s, i) => (
                  <li key={s.record_id} onClick={() => setSelected(i)} data-testid="official-shelter" className={`cursor-pointer rounded-xl border bg-white p-3 ${selected === i ? "border-[#C2410C] ring-1 ring-[#C2410C]" : "border-rk-line"}`}>
                    <div className="flex items-start gap-3">
                      <button type="button" aria-pressed={selected === i} aria-label={tr(`Show number ${i + 1} on the map`, `মানচিত্রে ${n(i + 1)} নম্বর দেখান`)} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold text-white ${selected === i ? "bg-[#C2410C]" : "bg-[#165B43]"}`}>{n(i + 1)}</button>
                      <div className="min-w-0 flex-1">
                        {i === 0 && <p className="text-[11px] font-bold uppercase tracking-wide text-[#C2410C]">{tr("Nearest", "সবচেয়ে কাছে")}</p>}
                        <h3 className="text-[15px] font-extrabold leading-snug text-rk-forest">{s.name ?? tr("Name not recorded", "নাম নথিভুক্ত নেই")}</h3>
                        <p className="text-[12.5px] text-rk-muted">{[SHELTER_CATEGORY[s.category][bn ? "bn" : "en"], s.upazila, s.district].filter(Boolean).join(" · ")}</p>
                        {s.covering_people ? <p className="text-[12.5px] text-rk-ink">{tr(`Recorded to cover ${n(s.covering_people)} people`, `${n(s.covering_people)} জনের জন্য নথিভুক্ত`)}</p> : null}
                      </div>
                      {s.distance_km != null && <p className="shrink-0 text-[17px] font-extrabold tabular-nums text-rk-forest">{n(s.distance_km)} <span className="text-[12px]">{tr("km", "কিমি")}</span></p>}
                    </div>
                    {s.under_construction && <p className="mt-2 rounded-lg bg-rk-danger-soft px-2.5 py-1.5 text-[12.5px] font-semibold text-rk-danger" role="note">{tr("Listed as under construction. Call before going.", "নির্মাণাধীন বলে নথিভুক্ত। যাওয়ার আগে ফোন করুন।")}</p>}
                    {s.contact && <p className="mt-1.5 flex gap-1.5 text-[13px] text-rk-ink"><Phone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{s.contact}</p>}
                    {s.shared_location && <p className="mt-1.5 text-[12px] text-rk-muted">{tr("Map position may be approximate.", "মানচিত্রের অবস্থান আনুমানিক হতে পারে।")}</p>}
                    <a href={directions(s)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-rk-brand text-[13.5px] font-bold text-rk-brand-strong hover:bg-rk-brand-soft"><Navigation className="h-4 w-4" aria-hidden="true" />{tr("Directions", "পথ দেখুন")}</a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <p className="text-[13px] text-rk-ink">
        {tr("Rokkha does not know if a shelter is open now or has space. In danger call ", "আশ্রয়কেন্দ্রটি এখন খোলা আছে কি না বা জায়গা আছে কি না, রক্ষা জানে না। বিপদে কল করুন ")}
        <a href="tel:999" className="font-bold underline">{n(999)}</a> {tr("or", "বা")} <a href="tel:1090" className="font-bold underline">{n(1090)}</a>.
      </p>
      {data?.status === "ok" && (
        <p className="text-[11.5px] text-rk-muted">
          {tr("Source: Department of Disaster Management, ", "উৎস: দুর্যোগ ব্যবস্থাপনা অধিদপ্তর, ")}
          <a href={data.source_url} target="_blank" rel="noopener noreferrer" className="underline">DDM AWARE</a>. {tr("Distances are straight-line. DDM gives no inspection date.", "দূরত্ব সোজা রেখায়। ডিডিএম কোনো পরিদর্শনের তারিখ দেয়নি।")}
        </p>
      )}
    </section>
  );
}
