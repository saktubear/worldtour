import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CountryRecord, StateRecord } from '../types/world';
import { COUNTRIES_WITH_GEOMETRY, findCountryAtLatLng } from '../data/worldData';
import { type Admin1StateRecord, findAdmin1StateAtLatLng } from '../utils/stateBoundaries';
import { formatClockInZone, getSubsolarPoint } from '../utils/timeEngine';

interface CanvasGlobeFallbackProps {
  referenceDate: Date;
  use24h: boolean;
  selectedCountry: CountryRecord | null;
  selectedState: StateRecord | null;
  countryAdminStates: Admin1StateRecord[];
  autoRotate: boolean;
  daylightShading?: boolean;
  resetSignal: number;
  zoomStepSignal?: { delta: number; nonce: number } | null;
  flyToTarget?: { lat: number; lng: number; distance?: number; nonce: number } | null;
  onSelectCountry: (country: CountryRecord) => void;
  onSelectState: (state: StateRecord) => void;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function getBiomeFill(lat: number): string {
  const absLat = Math.abs(lat);
  if (absLat > 70) return '#e9f2fb';
  if (absLat > 56) return '#4b7a5e';
  if (absLat > 36) return '#3b8b55';
  if (absLat > 17) return '#c2a064';
  return '#257543';
}

function projectOrtho(
  lat: number,
  lng: number,
  cLatRad: number,
  cLngRad: number,
  radius: number,
  cx: number,
  cy: number
): { x: number; y: number; cosC: number } {
  const phi = lat * DEG2RAD;
  const lam = lng * DEG2RAD;
  const dLam = lam - cLngRad;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosCLat = Math.cos(cLatRad);
  const sinCLat = Math.sin(cLatRad);

  const cosC = sinCLat * sinPhi + cosCLat * cosPhi * Math.cos(dLam);
  const x = cx + radius * cosPhi * Math.sin(dLam);
  const y = cy - radius * (cosCLat * sinPhi - sinCLat * cosPhi * Math.cos(dLam));
  return { x, y, cosC };
}

function inverseOrtho(
  px: number,
  py: number,
  cLatRad: number,
  cLngRad: number,
  radius: number,
  cx: number,
  cy: number
): { lat: number; lng: number } | null {
  const dx = (px - cx) / radius;
  const dy = -(py - cy) / radius;
  const rho = Math.hypot(dx, dy);
  if (rho > 1) return null;
  if (rho < 1e-6) {
    return { lat: cLatRad * RAD2DEG, lng: cLngRad * RAD2DEG };
  }
  const c = Math.asin(Math.min(1, rho));
  const cosC = Math.cos(c);
  const sinC = Math.sin(c);
  const sinCLat = Math.sin(cLatRad);
  const cosCLat = Math.cos(cLatRad);

  const lat = Math.asin(cosC * sinCLat + (dy * sinC * cosCLat) / rho) * RAD2DEG;
  let lng =
    (cLngRad +
      Math.atan2(dx * sinC, rho * cosCLat * cosC - dy * sinCLat * sinC)) *
    RAD2DEG;
  if (lng > 180) lng -= 360;
  if (lng < -180) lng += 360;
  return { lat, lng };
}

export const CanvasGlobeFallback: React.FC<CanvasGlobeFallbackProps> = ({
  referenceDate,
  use24h,
  selectedCountry,
  selectedState,
  countryAdminStates,
  autoRotate,
  daylightShading = true,
  resetSignal,
  zoomStepSignal,
  flyToTarget,
  onSelectCountry,
  onSelectState,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [hoveredCountry, setHoveredCountry] = useState<CountryRecord | null>(null);
  const [hoverScreen, setHoverScreen] = useState<{ x: number; y: number } | null>(null);
  const [hoveredState, setHoveredState] = useState<Admin1StateRecord | null>(null);

  const viewRef = useRef({
    lat: 20,
    lng: 12,
    targetLat: 20,
    targetLng: 12,
    zoom: 1,
    targetZoom: 1,
    isDragging: false,
  });

  const propsRef = useRef({
    selectedCountry,
    selectedState,
    countryAdminStates,
    hoveredCountry,
    hoveredState,
    autoRotate,
    daylightShading,
    referenceDate,
    onSelectCountry,
    onSelectState,
  });
  propsRef.current = {
    selectedCountry,
    selectedState,
    countryAdminStates,
    hoveredCountry,
    hoveredState,
    autoRotate,
    daylightShading,
    referenceDate,
    onSelectCountry,
    onSelectState,
  };

  useEffect(() => {
    if (selectedState) {
      viewRef.current.targetLat = selectedState.lat;
      viewRef.current.targetLng = selectedState.lng;
      viewRef.current.targetZoom = 2.6;
    } else if (selectedCountry) {
      viewRef.current.targetLat = selectedCountry.lat;
      viewRef.current.targetLng = selectedCountry.lng;
      viewRef.current.targetZoom =
        selectedCountry.area > 4_000_000 ? 1.35 : selectedCountry.area < 50_000 ? 2.4 : 1.8;
    }
  }, [selectedCountry, selectedState]);

  useEffect(() => {
    if (!flyToTarget) return;
    viewRef.current.targetLat = flyToTarget.lat;
    viewRef.current.targetLng = flyToTarget.lng;
    viewRef.current.targetZoom = flyToTarget.distance ? Math.max(1, 3.2 - flyToTarget.distance) : 2.3;
  }, [flyToTarget]);

  useEffect(() => {
    if (resetSignal === 0) return;
    viewRef.current.targetLat = 20;
    viewRef.current.targetLng = 12;
    viewRef.current.targetZoom = 1;
  }, [resetSignal]);

  useEffect(() => {
    if (!zoomStepSignal) return;
    const factor = zoomStepSignal.delta < 0 ? 1.25 : 0.8;
    viewRef.current.targetZoom = Math.max(0.85, Math.min(5, viewRef.current.targetZoom * factor));
  }, [zoomStepSignal]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth || 640;
    let height = container.clientHeight || 480;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = Math.max(container.clientWidth, 240);
      height = Math.max(container.clientHeight, 240);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const resizeObs = new ResizeObserver(resize);
    resizeObs.observe(container);

    let dragStartX = 0;
    let dragStartY = 0;
    let lastX = 0;
    let lastY = 0;

    const getLatLngAtClient = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const baseR = Math.min(width, height) * 0.41 * viewRef.current.zoom;
      return {
        px,
        py,
        latLng: inverseOrtho(
          px,
          py,
          viewRef.current.lat * DEG2RAD,
          viewRef.current.lng * DEG2RAD,
          baseR,
          width / 2,
          height / 2
        ),
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      viewRef.current.isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (viewRef.current.isDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        const scale = 0.25 / Math.max(0.7, viewRef.current.zoom);
        viewRef.current.lng -= dx * scale;
        if (viewRef.current.lng > 180) viewRef.current.lng -= 360;
        if (viewRef.current.lng < -180) viewRef.current.lng += 360;
        viewRef.current.lat = Math.max(-80, Math.min(80, viewRef.current.lat + dy * scale));
        viewRef.current.targetLat = viewRef.current.lat;
        viewRef.current.targetLng = viewRef.current.lng;
        setHoverScreen(null);
        return;
      }

      const { px, py, latLng } = getLatLngAtClient(e.clientX, e.clientY);
      if (!latLng) {
        setHoveredCountry(null);
        setHoveredState(null);
        setHoverScreen(null);
        canvas.style.cursor = 'grab';
        return;
      }

      const { selectedCountry: selC, countryAdminStates: adminSt } = propsRef.current;
      if (selC && adminSt.length > 0) {
        const st = findAdmin1StateAtLatLng(adminSt, latLng.lat, latLng.lng);
        if (st) {
          canvas.style.cursor = 'pointer';
          setHoveredState(st);
          setHoveredCountry(null);
          setHoverScreen(null);
          return;
        }
      }
      setHoveredState(null);

      const hit = findCountryAtLatLng(latLng.lat, latLng.lng);
      if (hit) {
        canvas.style.cursor = 'pointer';
        setHoveredCountry(hit);
        if (hit.cca2 !== selC?.cca2) {
          setHoverScreen({ x: px, y: py });
        } else {
          setHoverScreen(null);
        }
      } else {
        canvas.style.cursor = 'grab';
        setHoveredCountry(null);
        setHoverScreen(null);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!viewRef.current.isDragging) return;
      viewRef.current.isDragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) < 5) {
        const { latLng } = getLatLngAtClient(e.clientX, e.clientY);
        if (latLng) {
          const {
            selectedCountry: selC,
            countryAdminStates: adminSt,
            onSelectCountry: selCountryFn,
            onSelectState: selStateFn,
          } = propsRef.current;

          if (selC && adminSt.length > 0) {
            const st = findAdmin1StateAtLatLng(adminSt, latLng.lat, latLng.lng);
            if (st) {
              selStateFn(st);
              return;
            }
          }
          const hit = findCountryAtLatLng(latLng.lat, latLng.lng);
          if (hit) selCountryFn(hit);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      viewRef.current.targetZoom = Math.max(0.85, Math.min(5, viewRef.current.targetZoom * factor));
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    let animId = 0;
    let prevTime = performance.now();

    const drawRingOrtho = (
      ring: number[][],
      cLatRad: number,
      cLngRad: number,
      radius: number,
      cx: number,
      cy: number
    ): boolean => {
      let anyVisible = false;
      let started = false;
      for (let i = 0; i < ring.length; i++) {
        const pt = projectOrtho(ring[i][1], ring[i][0], cLatRad, cLngRad, radius, cx, cy);
        if (pt.cosC > -0.08) {
          anyVisible = true;
          if (!started) {
            ctx.moveTo(pt.x, pt.y);
            started = true;
          } else {
            ctx.lineTo(pt.x, pt.y);
          }
        } else {
          started = false;
        }
      }
      return anyVisible;
    };

    const render = (nowMs: number) => {
      animId = requestAnimationFrame(render);
      const dt = Math.min(0.05, (nowMs - prevTime) / 1000);
      prevTime = nowMs;

      const v = viewRef.current;
      const {
        selectedCountry: selC,
        selectedState: selS,
        countryAdminStates: adminSt,
        hoveredCountry: hovC,
        hoveredState: hovS,
        autoRotate: spin,
        daylightShading: useShading,
        referenceDate: refDate,
      } = propsRef.current;

      if (spin && !v.isDragging && !selC) {
        v.targetLng += dt * 7;
        if (v.targetLng > 180) v.targetLng -= 360;
      }

      const damp = 1 - Math.exp(-6 * dt);
      v.lat += (v.targetLat - v.lat) * damp;
      let dLng = v.targetLng - v.lng;
      if (dLng > 180) dLng -= 360;
      if (dLng < -180) dLng += 360;
      v.lng += dLng * damp;
      v.zoom += (v.targetZoom - v.zoom) * damp;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle starfield background
      for (let i = 0; i < 65; i++) {
        const sx = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
        const sy = ((Math.sin(i * 78.233) * 19341.123) % 1 + 1) % 1;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(99,228,238,0.45)' : 'rgba(220,232,255,0.38)';
        ctx.fillRect(sx * width, sy * height, i % 5 === 0 ? 1.8 : 1.1, i % 5 === 0 ? 1.8 : 1.1);
      }

      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.41 * v.zoom;
      const cLatRad = v.lat * DEG2RAD;
      const cLngRad = v.lng * DEG2RAD;

      // Clip to globe sphere
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // Rich oceanic fill
      const oceanGrad = ctx.createRadialGradient(
        cx - radius * 0.25,
        cy - radius * 0.25,
        radius * 0.1,
        cx,
        cy,
        radius
      );
      oceanGrad.addColorStop(0, '#1e78ba');
      oceanGrad.addColorStop(0.65, '#11548e');
      oceanGrad.addColorStop(1, '#0a3561');
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // Graticule meridians/parallels
      ctx.strokeStyle = 'rgba(185, 225, 255, 0.08)';
      ctx.lineWidth = 0.7;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lng = -180; lng <= 180; lng += 6) {
          const pt = projectOrtho(lat, lng, cLatRad, cLngRad, radius, cx, cy);
          if (pt.cosC > 0) {
            if (!started) {
              ctx.moveTo(pt.x, pt.y);
              started = true;
            } else ctx.lineTo(pt.x, pt.y);
          } else started = false;
        }
        ctx.stroke();
      }

      // Draw countries with biome land colors
      for (const country of COUNTRIES_WITH_GEOMETRY) {
        const isSelected = selC?.cca2 === country.cca2;
        const isHovered = hovC?.cca2 === country.cca2;

        ctx.beginPath();
        let visible = false;
        for (const poly of country.polygons) {
          for (const ring of poly.rings) {
            if (drawRingOrtho(ring, cLatRad, cLngRad, radius, cx, cy)) {
              visible = true;
            }
          }
        }
        if (!visible) continue;

        ctx.fillStyle = getBiomeFill(country.lat);
        ctx.fill('evenodd');

        ctx.strokeStyle = isSelected
          ? '#63e4ee'
          : isHovered
            ? '#a58bff'
            : 'rgba(195, 238, 255, 0.35)';
        ctx.lineWidth = isSelected ? 2 : isHovered ? 1.4 : 0.7;
        ctx.stroke();
      }

      // Draw Admin-1 state boundaries inside selected country (NO names shown)
      if (selC && adminSt.length > 0) {
        for (const st of adminSt) {
          const isStSelected = selS?.id === st.id || selS?.name.toLowerCase() === st.name.toLowerCase();
          const isStHovered = hovS?.id === st.id;
          ctx.beginPath();
          let vis = false;
          for (const ring of st.polys) {
            if (drawRingOrtho(ring, cLatRad, cLngRad, radius, cx, cy)) vis = true;
          }
          if (!vis) continue;
          if (isStSelected) {
            ctx.fillStyle = 'rgba(117, 226, 176, 0.28)';
            ctx.fill();
            ctx.strokeStyle = '#75e2b0';
            ctx.lineWidth = 2;
          } else if (isStHovered) {
            ctx.fillStyle = 'rgba(165, 139, 255, 0.22)';
            ctx.fill();
            ctx.strokeStyle = '#a58bff';
            ctx.lineWidth = 1.4;
          } else {
            ctx.strokeStyle = 'rgba(194, 240, 255, 0.55)';
            ctx.lineWidth = 0.85;
          }
          ctx.stroke();
        }
      }

      // Subtle solar twilight shading when daylightShading is active
      if (useShading) {
        const sub = getSubsolarPoint(refDate);
        const sunProj = projectOrtho(sub.lat, sub.lng, cLatRad, cLngRad, radius, cx, cy);
        const sunDx = (sunProj.x - cx) / radius;
        const sunDy = (sunProj.y - cy) / radius;
        const sunLen = Math.hypot(sunDx, sunDy) || 1;
        const nx = sunDx / sunLen;
        const ny = sunDy / sunLen;
        const shadowOffset = (1 - Math.max(-1, Math.min(1, sunProj.cosC))) * 0.5;
        const grad = ctx.createLinearGradient(
          cx + nx * radius * 0.9,
          cy + ny * radius * 0.9,
          cx - nx * radius * (0.9 + shadowOffset),
          cy - ny * radius * (0.9 + shadowOffset)
        );
        grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(0.55, 'rgba(6, 12, 32, 0.08)');
        grad.addColorStop(1, 'rgba(4, 8, 22, 0.42)');
        ctx.fillStyle = grad;
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      }

      ctx.restore();

      // Subtle globe perimeter stroke
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(99, 228, 238, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      resizeObs.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, []);

  const hoveredTime = useMemo(() => {
    if (!hoveredCountry) return '';
    return formatClockInZone(referenceDate, hoveredCountry.primaryTimezone, use24h);
  }, [hoveredCountry, referenceDate, use24h]);

  return (
    <div ref={containerRef} className="relative w-full h-full select-none overflow-hidden">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {hoveredCountry && hoverScreen && hoveredCountry.cca2 !== selectedCountry?.cca2 && (
        <div
          className="pointer-events-none absolute z-30 px-3 py-2 rounded-xl bg-[#0c1227]/90 border border-[rgba(178,197,255,0.22)] backdrop-blur-xl shadow-[0_14px_40px_rgba(0,0,0,0.65)]"
          style={{
            transform: `translate3d(${Math.min(hoverScreen.x + 14, (containerRef.current?.clientWidth || 800) - 200)}px, ${Math.max(12, hoverScreen.y - 46)}px, 0)`,
          }}
        >
          <div className="flex items-center gap-2">
            <span className="text-base leading-none">{hoveredCountry.flagEmoji}</span>
            <span className="font-display font-semibold text-xs text-white whitespace-nowrap">
              {hoveredCountry.name}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#63e4ee]">
            {hoveredTime}
          </div>
        </div>
      )}
    </div>
  );
};
