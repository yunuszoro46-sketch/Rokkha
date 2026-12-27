"use client";

// A small, still map of one district: a pale street map with rivers, or aerial background imagery.
// The imagery is a general basemap. It is never the satellite pass the flood reading comes from, and the page says so.

import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { loadDistricts, loadIndex, loadRivers, placeName } from "../map/geoData";

const OSM = { tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' };
const IMAGERY = { tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], attribution: "Imagery © Esri, Maxar, Earthstar Geographics" };

export function DistrictMiniMap({ pcode, name, kind, bn, className = "" }: { pcode: string; name: string; kind: "streets" | "imagery"; bn: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    let closed = false;
    let map: maplibregl.Map;
    setFailed(false);
    try {
      map = new maplibregl.Map({
        container: box.current, interactive: false, attributionControl: false, center: [90.3, 23.8], zoom: 7, fadeDuration: 0,
        style: {
          version: 8,
          sources: { base: { type: "raster", tileSize: 256, maxzoom: 17, ...(kind === "imagery" ? IMAGERY : OSM) } },
          layers: [
            { id: "bg", type: "background", paint: { "background-color": kind === "imagery" ? "#3D5240" : "#EEF1EF" } },
            { id: "base", type: "raster", source: "base", paint: kind === "imagery" ? {} : { "raster-saturation": -1, "raster-opacity": 0.45, "raster-brightness-min": 0.25 } },
          ],
        },
      });
    } catch {
      setFailed(true);
      return;
    }
    map.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-left");
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(box.current);

    Promise.all([loadDistricts(), loadIndex(), kind === "streets" ? loadRivers() : null, new Promise<void>((done) => map.once("load", () => done()))])
      .then(([districts, index, rivers]) => {
        if (closed) return;
        const shape = districts.features.find((f) => f.properties?.pcode === pcode);
        const place = index.find((p) => p.pcode === pcode);
        if (!shape || !place) { setFailed(true); return; }
        const imagery = kind === "imagery";
        if (rivers) {
          map.addSource("rivers", { type: "geojson", data: rivers });
          map.addLayer({ id: "rivers", type: "line", source: "rivers", paint: { "line-color": "#7DB7E8", "line-width": ["match", ["get", "rank"], 1, 5, 2, 3, 1.5] } });
        }
        map.addSource("district", { type: "geojson", data: shape });
        if (!imagery) map.addLayer({ id: "fill", type: "fill", source: "district", paint: { "fill-color": "#CFE6B8", "fill-opacity": 0.55 } }, rivers ? "rivers" : undefined);
        map.addLayer({ id: "edge", type: "line", source: "district", paint: { "line-color": imagery ? "#FFFFFF" : "#1B6249", "line-width": imagery ? 1.75 : 2.5 } });
        map.fitBounds(place.bbox, { padding: imagery ? 14 : 28, duration: 0 });
        if (!imagery) {
          const label = document.createElement("div");
          label.textContent = placeName(place, bn);
          label.style.cssText = "font-weight:800;font-size:16px;color:#173D32;text-shadow:0 0 4px #fff,0 0 4px #fff,0 0 4px #fff";
          new maplibregl.Marker({ element: label }).setLngLat(place.label).addTo(map);
        }
      })
      .catch(() => { if (!closed) setFailed(true); });

    return () => { closed = true; resize.disconnect(); map.remove(); };
  }, [pcode, kind, bn]);

  return (
    <div className={`relative overflow-hidden rounded-xl bg-rk-secondary ${className}`} role="img"
      aria-label={kind === "imagery" ? (bn ? `${name}: আকাশ থেকে তোলা পটভূমির ছবি` : `${name}: aerial background imagery`) : (bn ? `${name} জেলার মানচিত্র` : `Map of ${name} district`)}>
      {/* MapLibre's CSS makes its container position:relative, so it sits inside a positioned box. */}
      <div className="absolute inset-0"><div ref={box} className="h-full w-full" /></div>
      {failed && <p className="absolute inset-0 flex items-center justify-center bg-rk-secondary px-4 text-center text-[13px] text-rk-muted">{bn ? "মানচিত্র দেখানো যাচ্ছে না।" : "The map could not be shown."}</p>}
    </div>
  );
}
