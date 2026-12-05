import * as THREE from 'three';
import type { CountryRecord, GlobeMapStyle } from '../types/world';
import { COUNTRIES_WITH_GEOMETRY } from '../data/worldData';
import { getOffsetColor, getOffsetMinutes } from './timeEngine';

const POLITICAL_PALETTE = [
  '#1d3557',
  '#264653',
  '#2a4d69',
  '#3b426b',
  '#284b63',
  '#355070',
  '#1f4068',
  '#2c3e50',
  '#34495e',
  '#244855',
];

function drawCountryPolygonsToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  country: CountryRecord
) {
  ctx.beginPath();
  for (const poly of country.polygons) {
    for (const ring of poly.rings) {
      if (ring.length < 2) continue;
      let prevLng = ring[0][0];
      const startX = ((prevLng + 180) / 360) * width;
      const startY = ((90 - ring[0][1]) / 180) * height;
      ctx.moveTo(startX, startY);
      for (let i = 1; i < ring.length; i++) {
        const lng = ring[i][0];
        const lat = ring[i][1];
        const x = ((lng + 180) / 360) * width;
        const y = ((90 - lat) / 180) * height;
        if (Math.abs(lng - prevLng) > 180) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        prevLng = lng;
      }
    }
  }
}

export function createEarthTextures(
  style: GlobeMapStyle,
  referenceDate: Date,
  maxAnisotropy: number
): {
  dayTexture: THREE.CanvasTexture;
} {
  const width = 2048;
  const height = 1024;

  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = width;
  dayCanvas.height = height;
  const dCtx = dayCanvas.getContext('2d')!;

  if (style === 'realistic') {
    // Rich oceanic depth gradient
    const oceanGrad = dCtx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0.0, '#2a648f');
    oceanGrad.addColorStop(0.15, '#135794');
    oceanGrad.addColorStop(0.5, '#0b4478');
    oceanGrad.addColorStop(0.85, '#135794');
    oceanGrad.addColorStop(1.0, '#2a648f');
    dCtx.fillStyle = oceanGrad;
    dCtx.fillRect(0, 0, width, height);

    // Subtle oceanic bathymetry contour bands
    dCtx.fillStyle = 'rgba(130, 220, 255, 0.035)';
    for (let i = 0; i < 24; i++) {
      const y = (i / 24) * height;
      dCtx.fillRect(0, y, width, 1);
    }

    // Fast turquoise coastal continental shelf stroke (zero GPU shadowBlur stall)
    dCtx.strokeStyle = 'rgba(42, 188, 236, 0.36)';
    dCtx.lineWidth = 4.5;
    dCtx.lineJoin = 'round';
    for (const c of COUNTRIES_WITH_GEOMETRY) {
      drawCountryPolygonsToCanvas(dCtx, width, height, c);
      dCtx.stroke();
    }

    // Vivid natural biome landmass shading
    const landGrad = dCtx.createLinearGradient(0, 0, 0, height);
    landGrad.addColorStop(0.0, '#eef5fc');   // Arctic ice cap
    landGrad.addColorStop(0.11, '#4c7b5f');  // Boreal forests & tundra
    landGrad.addColorStop(0.23, '#3b8b55');  // Northern temperate plains
    landGrad.addColorStop(0.35, '#c6a468');  // Sahara / Arabian / arid belt
    landGrad.addColorStop(0.49, '#237543');  // Equatorial rainforests
    landGrad.addColorStop(0.64, '#b8945a');  // Southern arid & savanna
    landGrad.addColorStop(0.76, '#3f8657');  // Southern temperate
    landGrad.addColorStop(0.88, '#9eb7cc');  // Sub-Antarctic coast
    landGrad.addColorStop(1.0, '#f1f6fc');   // Antarctic ice sheet

    dCtx.fillStyle = landGrad;
    for (const c of COUNTRIES_WITH_GEOMETRY) {
      drawCountryPolygonsToCanvas(dCtx, width, height, c);
      dCtx.fill('evenodd');
      dCtx.strokeStyle = 'rgba(198, 240, 255, 0.36)';
      dCtx.lineWidth = 0.75;
      dCtx.stroke();
    }
  } else if (style === 'political') {
    dCtx.fillStyle = '#092442';
    dCtx.fillRect(0, 0, width, height);
    COUNTRIES_WITH_GEOMETRY.forEach((c, idx) => {
      drawCountryPolygonsToCanvas(dCtx, width, height, c);
      dCtx.fillStyle = POLITICAL_PALETTE[idx % POLITICAL_PALETTE.length];
      dCtx.fill('evenodd');
      dCtx.strokeStyle = 'rgba(180, 220, 255, 0.5)';
      dCtx.lineWidth = 1.0;
      dCtx.stroke();
    });
  } else if (style === 'timezone') {
    dCtx.fillStyle = '#071b33';
    dCtx.fillRect(0, 0, width, height);

    dCtx.strokeStyle = 'rgba(99, 228, 238, 0.16)';
    dCtx.lineWidth = 1;
    for (let lng = -180; lng <= 180; lng += 15) {
      const x = ((lng + 180) / 360) * width;
      dCtx.beginPath();
      dCtx.moveTo(x, 0);
      dCtx.lineTo(x, height);
      dCtx.stroke();
    }

    for (const c of COUNTRIES_WITH_GEOMETRY) {
      const off = getOffsetMinutes(referenceDate, c.primaryTimezone);
      drawCountryPolygonsToCanvas(dCtx, width, height, c);
      dCtx.fillStyle = getOffsetColor(off);
      dCtx.globalAlpha = 0.82;
      dCtx.fill('evenodd');
      dCtx.globalAlpha = 1;
      dCtx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      dCtx.lineWidth = 0.9;
      dCtx.stroke();
    }
  } else {
    dCtx.fillStyle = '#061224';
    dCtx.fillRect(0, 0, width, height);
    for (const c of COUNTRIES_WITH_GEOMETRY) {
      drawCountryPolygonsToCanvas(dCtx, width, height, c);
      dCtx.fillStyle = '#132746';
      dCtx.fill('evenodd');
      dCtx.strokeStyle = 'rgba(99, 228, 238, 0.38)';
      dCtx.lineWidth = 0.9;
      dCtx.stroke();
    }
  }

  // Subtle equirectangular graticule
  dCtx.strokeStyle = 'rgba(185, 225, 255, 0.08)';
  dCtx.lineWidth = 0.7;
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * height;
    dCtx.beginPath();
    dCtx.moveTo(0, y);
    dCtx.lineTo(width, y);
    dCtx.stroke();
  }

  const dayTexture = new THREE.CanvasTexture(dayCanvas);
  dayTexture.colorSpace = THREE.SRGBColorSpace;
  dayTexture.anisotropy = maxAnisotropy;
  dayTexture.wrapS = THREE.RepeatWrapping;
  dayTexture.wrapT = THREE.ClampToEdgeWrapping;

  return { dayTexture };
}

/**
 * Generates procedural swirling cloud layer CanvasTexture
 */
export function createCloudTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const data = img.data;

  // Deterministic pseudo-FBM bands simulating trade winds & mid-latitude cyclones
  for (let y = 0; y < height; y++) {
    const v = y / height;
    const latRad = (0.5 - v) * Math.PI;
    const latBand = Math.cos(latRad * 2.4) * 0.15 + 0.5;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const lonRad = u * Math.PI * 2;
      const n1 = Math.sin(lonRad * 3.0 + Math.sin(latRad * 4.0) * 1.4) * Math.cos(latRad * 5.0);
      const n2 = Math.sin(lonRad * 7.0 - latRad * 8.0 + 1.2) * 0.5;
      const n3 = Math.cos(lonRad * 13.0 + latRad * 14.0) * 0.25;
      const n4 = Math.sin(lonRad * 23.0 - latRad * 19.0) * 0.125;
      const raw = (n1 + n2 + n3 + n4) * 0.28 + latBand * 0.45;
      const alpha = Math.max(0, Math.min(1, (raw - 0.36) * 2.2));
      const idx = (y * width + x) * 4;
      data[idx] = 235;
      data[idx + 1] = 244;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(alpha * 115);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function latLngToVector3(lat: number, lng: number, radius = 1): THREE.Vector3 {
  const phi = ((lng + 180) * Math.PI) / 180;
  const theta = ((90 - lat) * Math.PI) / 180;
  const x = -radius * Math.cos(phi) * Math.sin(theta);
  const y = radius * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  return new THREE.Vector3(x, y, z);
}

export function vector3ToLatLng(v: THREE.Vector3): { lat: number; lng: number } {
  const r = v.length() || 1;
  const theta = Math.acos(Math.max(-1, Math.min(1, v.y / r)));
  const lat = 90 - (theta * 180) / Math.PI;
  let phi = Math.atan2(v.z, -v.x);
  if (phi < 0) phi += Math.PI * 2;
  const lng = (phi * 180) / Math.PI - 180;
  return { lat, lng };
}

export function buildBordersGeometry(
  countries: CountryRecord[],
  radius = 1.003
): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const country of countries) {
    for (const poly of country.polygons) {
      for (const ring of poly.rings) {
        for (let i = 0; i < ring.length - 1; i++) {
          const [lng1, lat1] = ring[i];
          const [lng2, lat2] = ring[i + 1];
          if (Math.abs(lng1 - lng2) > 90) continue;
          const p1 = latLngToVector3(lat1, lng1, radius);
          const p2 = latLngToVector3(lat2, lng2, radius);
          positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        }
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geom;
}
