// Falling rain drawn over the map: only inside districts where rain is forecast or was recorded, more drops for more
// rain. Drops are a picture of the district's amount, not places where rain was measured.
import type maplibregl from "maplibre-gl";
import { rainClass } from "./scales";

type Ring = [number, number][];
interface Shape { rings: Ring[]; bbox: [number, number, number, number]; area: number }

function inside(x: number, y: number, rings: Ring[]): boolean {
  let hit = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}

const MOST = 80;

export class RainDrops {
  private shapes = new Map<string, Shape>();
  private points = new Map<string, [number, number][]>();
  private drops: { at: [number, number]; x: number; y: number; phase: number; speed: number; len: number; ink: string }[] = [];
  private frame = 0;
  private last = 0;
  private readonly ctx: CanvasRenderingContext2D | null;

  constructor(private map: maplibregl.Map, private canvas: HTMLCanvasElement, districts: GeoJSON.FeatureCollection, private still: boolean) {
    this.ctx = canvas.getContext("2d");
    for (const f of districts.features) {
      const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
      const rings = (g.type === "Polygon" ? g.coordinates : g.coordinates.flat()) as Ring[];
      const bbox: Shape["bbox"] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const r of rings) for (const [x, y] of r) {
        bbox[0] = Math.min(bbox[0], x); bbox[1] = Math.min(bbox[1], y); bbox[2] = Math.max(bbox[2], x); bbox[3] = Math.max(bbox[3], y);
      }
      this.shapes.set(String(f.properties?.pcode), { rings, bbox, area: Number(f.properties?.area_sqkm) || 2000 });
    }
    map.on("move", this.place);
    map.on("resize", this.place);
  }

  private spots(pcode: string): [number, number][] {
    const known = this.points.get(pcode);
    if (known) return known;
    const s = this.shapes.get(pcode);
    const out: [number, number][] = [];
    for (let tries = 0; s && out.length < MOST && tries < 1500; tries++) {
      const x = s.bbox[0] + Math.random() * (s.bbox[2] - s.bbox[0]), y = s.bbox[1] + Math.random() * (s.bbox[3] - s.bbox[1]);
      if (inside(x, y, s.rings)) out.push([x, y]);
    }
    this.points.set(pcode, out);
    return out;
  }

  /** Rain of one day by district. Null clears the sky. */
  show(rain: Record<string, number> | null, dark: boolean) {
    this.drops = [];
    for (const [pcode, mm] of Object.entries(rain ?? {})) {
      const c = rainClass(mm);
      if (!c.drops) continue;
      const size = Math.min(1.7, Math.max(0.5, (this.shapes.get(pcode)?.area ?? 2000) / 2300));
      const ink = !dark || c.id === "light" ? "rgba(29,78,216,.8)" : "rgba(255,255,255,.92)";
      for (const at of this.spots(pcode).slice(0, Math.round(c.drops * size)))
        this.drops.push({ at, x: 0, y: 0, phase: Math.random(), speed: 0.9 + Math.random() * 0.7, len: c.drops >= 32 ? 13 : c.drops >= 18 ? 10 : 7, ink });
    }
    this.place();
    cancelAnimationFrame(this.frame);
    if (this.drops.length && !this.still) this.frame = requestAnimationFrame(this.tick);
    else this.draw(0);
  }

  private place = () => {
    const box = this.map.getContainer();
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(box.clientWidth * ratio) || this.canvas.height !== Math.round(box.clientHeight * ratio)) {
      this.canvas.width = Math.round(box.clientWidth * ratio);
      this.canvas.height = Math.round(box.clientHeight * ratio);
    }
    this.ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (const d of this.drops) {
      const p = this.map.project(d.at);
      d.x = p.x; d.y = p.y;
    }
    if (this.still) this.draw(0);
  };

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    if (now - this.last < 32) return; // about 30 pictures a second is smooth enough and kind to phones
    const step = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.draw(step);
  };

  private draw(step: number) {
    const c = this.ctx;
    if (!c) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    c.clearRect(0, 0, w, h);
    c.lineWidth = 1.7;
    c.lineCap = "round";
    for (const d of this.drops) {
      d.phase = (d.phase + step * d.speed) % 1;
      if (d.x < -20 || d.y < -30 || d.x > w + 20 || d.y > h + 20) continue;
      c.strokeStyle = d.ink;
      c.beginPath();
      if (d.phase < 0.8) {
        const y = d.y - 30 * (1 - d.phase / 0.8);
        c.globalAlpha = Math.min(1, d.phase * 4);
        c.moveTo(d.x + d.len * 0.22, y - d.len);
        c.lineTo(d.x, y);
      } else {
        const k = (d.phase - 0.8) / 0.2; // a small ring where the drop lands
        c.globalAlpha = 1 - k;
        c.ellipse(d.x, d.y, 1 + 5 * k, 0.5 + 2 * k, 0, 0, Math.PI * 2);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.map.off("move", this.place);
    this.map.off("resize", this.place);
  }
}
