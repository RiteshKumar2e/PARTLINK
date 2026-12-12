import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const TILE_URL = (import.meta.env.VITE_MAP_TILE_URL as string | undefined) || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = (import.meta.env.VITE_MAP_ATTRIBUTION as string | undefined) || '&copy; OpenStreetMap contributors';

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  verified?: boolean;
  highlighted?: boolean;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const pin = (kind: 'origin' | 'verified' | 'unverified', highlighted: boolean) =>
  L.divIcon({
    className: '',
    html: `<span class="map-pin map-pin--${kind}${highlighted ? ' is-active' : ''}"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

/** Supplier network map. Leaflet is managed imperatively; React only passes data in. */
export function NetworkMap({
  origin,
  radiusKm,
  points,
  onSelect,
  height = 460,
}: {
  origin: { lat: number; lng: number; label: string } | null;
  radiusKm?: number;
  points: MapPoint[];
  onSelect?: (id: string) => void;
  height?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false }).setView([20.5, 78.9], 5);
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 18 }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    map.current.on('focus', () => map.current?.scrollWheelZoom.enable());
    map.current.on('blur', () => map.current?.scrollWheelZoom.disable());
    return () => {
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const bounds: L.LatLngExpression[] = [];
    if (origin) {
      if (radiusKm) {
        L.circle([origin.lat, origin.lng], { radius: radiusKm * 1000, color: '#1f6f4a', weight: 1, dashArray: '4 4', fillOpacity: 0.03 }).addTo(g);
      }
      L.marker([origin.lat, origin.lng], { icon: pin('origin', false), keyboard: false, zIndexOffset: 1000 })
        .bindTooltip(escapeHtml(origin.label), { direction: 'top', offset: [0, -8] })
        .addTo(g);
      bounds.push([origin.lat, origin.lng]);
    }
    for (const p of points) {
      const marker = L.marker([p.lat, p.lng], { icon: pin(p.verified ? 'verified' : 'unverified', !!p.highlighted), title: p.label, alt: p.label });
      marker.bindTooltip(`<strong>${escapeHtml(p.label)}</strong>${p.sublabel ? `<br/>${escapeHtml(p.sublabel)}` : ''}`, { direction: 'top', offset: [0, -8] });
      marker.on('click', () => selectRef.current?.(p.id));
      marker.addTo(g);
      bounds.push([p.lat, p.lng]);
    }
    if (origin && radiusKm) {
      m.fitBounds(L.latLng(origin.lat, origin.lng).toBounds(radiusKm * 2000), { padding: [16, 16] });
    } else if (bounds.length > 1) {
      m.fitBounds(L.latLngBounds(bounds), { padding: [32, 32], maxZoom: 12 });
    } else if (bounds.length === 1) {
      m.setView(bounds[0]!, 11);
    }
  }, [origin, radiusKm, points]);

  return <div ref={el} className="network-map" style={{ height }} role="region" aria-label="Supplier network map" tabIndex={0} />;
}

/** Click (or drag the pin) to set an organization's location. */
export function LocationPicker({
  value,
  onChange,
  height = 260,
}: {
  value: { lat: number; lng: number } | null;
  onChange: (v: { lat: number; lng: number }) => void;
  height?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { scrollWheelZoom: false }).setView(value ? [value.lat, value.lng] : [20.5, 78.9], value ? 12 : 4);
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 18 }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => changeRef.current({ lat: round(e.latlng.lat), lng: round(e.latlng.lng) }));
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !value) return;
    if (!marker.current) {
      marker.current = L.marker([value.lat, value.lng], { icon: pin('origin', false), draggable: true }).addTo(m);
      marker.current.on('dragend', () => {
        const p = marker.current!.getLatLng();
        changeRef.current({ lat: round(p.lat), lng: round(p.lng) });
      });
      m.setView([value.lat, value.lng], Math.max(m.getZoom(), 11));
    } else {
      marker.current.setLatLng([value.lat, value.lng]);
    }
  }, [value]);

  return <div ref={el} className="network-map" style={{ height }} aria-label="Location picker map: click to place your site" />;
}

const round = (n: number) => Math.round(n * 1e5) / 1e5;
