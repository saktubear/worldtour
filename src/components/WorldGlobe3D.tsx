import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { CountryRecord, GlobeMapStyle, StateRecord } from '../types/world';
import { COUNTRIES_WITH_GEOMETRY, findCountryAtLatLng } from '../data/worldData';
import {
  buildBordersGeometry,
  createCloudTexture,
  createEarthTextures,
  latLngToVector3,
  vector3ToLatLng,
} from '../utils/earthTextures';
import {
  type Admin1StateRecord,
  buildAdmin1BordersGeometry,
  findAdmin1StateAtLatLng,
  loadAdmin1StatesForCountry,
} from '../utils/stateBoundaries';
import { formatClockInZone, getSubsolarPoint } from '../utils/timeEngine';
import { CanvasGlobeFallback } from './CanvasGlobeFallback';

interface WorldGlobe3DProps {
  mapStyle: GlobeMapStyle;
  referenceDate: Date;
  use24h: boolean;
  selectedCountry: CountryRecord | null;
  selectedState: StateRecord | null;
  showClouds: boolean;
  autoRotate: boolean;
  daylightShading: boolean;
  resetSignal: number;
  zoomStepSignal?: { delta: number; nonce: number } | null;
  flyToTarget?: { lat: number; lng: number; distance?: number; nonce: number } | null;
  onSelectCountry: (country: CountryRecord) => void;
  onSelectState: (state: StateRecord) => void;
}

const EARTH_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vNormalObj;

  void main() {
    vUv = uv;
    vNormalObj = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const EARTH_FRAGMENT_SHADER = `
  uniform sampler2D uDayMap;
  uniform vec3 uSunDir;
  uniform float uUseTerminator;

  varying vec2 vUv;
  varying vec3 vNormalObj;

  void main() {
    vec3 normal = normalize(vNormalObj);
    vec3 dayTex = texture2D(uDayMap, vUv).rgb;

    float sunDot = dot(normal, normalize(uSunDir));
    float dayFactor = smoothstep(-0.22, 0.22, sunDot);

    // Clean, matte-natural illumination without specular shine or yellow dots
    float shaded = mix(0.56, 1.04, dayFactor);
    float lightLevel = mix(1.0, shaded, uUseTerminator);

    gl_FragColor = vec4(dayTex * lightLevel, 1.0);
  }
`;

function clampDirLatitude(dir: THREE.Vector3, maxLatDeg = 82): THREE.Vector3 {
  const maxY = Math.sin((maxLatDeg * Math.PI) / 180);
  const clamped = dir.clone().normalize();
  if (Math.abs(clamped.y) > maxY) {
    const sign = clamped.y >= 0 ? 1 : -1;
    clamped.y = sign * maxY;
    const horiz = Math.sqrt(Math.max(0.0001, clamped.x * clamped.x + clamped.z * clamped.z));
    const targetHoriz = Math.sqrt(1 - maxY * maxY);
    clamped.x = (clamped.x / horiz) * targetHoriz;
    clamped.z = (clamped.z / horiz) * targetHoriz;
  }
  return clamped.normalize();
}

function disposeGroupChildren(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0] as THREE.LineSegments;
    child.geometry.dispose();
    if (Array.isArray(child.material)) {
      child.material.forEach((m) => m.dispose());
    } else if (child.material) {
      child.material.dispose();
    }
    group.remove(child);
  }
}

export const WorldGlobe3D: React.FC<WorldGlobe3DProps> = ({
  mapStyle,
  referenceDate,
  use24h,
  selectedCountry,
  selectedState,
  showClouds,
  autoRotate,
  daylightShading,
  resetSignal,
  zoomStepSignal,
  flyToTarget,
  onSelectCountry,
  onSelectState,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [hoveredCountry, setHoveredCountry] = useState<CountryRecord | null>(null);
  const [hoverScreen, setHoverScreen] = useState<{ x: number; y: number } | null>(null);

  // Loaded Admin-1 state boundary polygons for the currently selected country
  const [countryAdminStates, setCountryAdminStates] = useState<Admin1StateRecord[]>([]);
  const [hoveredAdminState, setHoveredAdminState] = useState<Admin1StateRecord | null>(null);

  const onSelectCountryRef = useRef(onSelectCountry);
  onSelectCountryRef.current = onSelectCountry;
  const onSelectStateRef = useRef(onSelectState);
  onSelectStateRef.current = onSelectState;

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const showCloudsRef = useRef(showClouds);
  showCloudsRef.current = showClouds;
  const selectedCountryRef = useRef(selectedCountry);
  selectedCountryRef.current = selectedCountry;
  const countryAdminStatesRef = useRef<Admin1StateRecord[]>(countryAdminStates);
  countryAdminStatesRef.current = countryAdminStates;

  const sceneObjectsRef = useRef<{
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    earthMat: THREE.ShaderMaterial;
    cloudMesh: THREE.Mesh;
    cloudTexture: THREE.CanvasTexture | null;
    selectedBorderGroup: THREE.Group;
    hoverBorderGroup: THREE.Group;
    stateBordersGroup: THREE.Group;
    hoveredStateBorderGroup: THREE.Group;
    selectedStateBorderGroup: THREE.Group;
    pulseRingGroup: THREE.Group;
    targetDir: THREE.Vector3;
    currentDir: THREE.Vector3;
    targetDist: number;
    currentDist: number;
    isUserInteracting: boolean;
    activeTextures: {
      dayTexture: THREE.CanvasTexture;
    } | null;
  } | null>(null);

  // Load real Admin-1 state boundaries whenever a country is clicked
  useEffect(() => {
    let cancelled = false;
    setHoveredAdminState(null);
    if (!selectedCountry) {
      setCountryAdminStates([]);
      return;
    }
    loadAdmin1StatesForCountry(selectedCountry).then((states) => {
      if (!cancelled) {
        setCountryAdminStates(states);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedCountry?.cca2]);

  // Build WebGL scene once on mount
  useEffect(() => {
    if (webglFailed) return;
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const canvas = document.createElement('canvas');
    const contextAttrs: WebGLContextAttributes = {
      antialias: true,
      alpha: true,
      powerPreference: 'default',
    };
    const gl =
      canvas.getContext('webgl2', contextAttrs) ||
      canvas.getContext('webgl', contextAttrs);

    if (!gl || gl.isContextLost()) {
      setWebglFailed(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        context: gl as WebGLRenderingContext,
        antialias: true,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    if (!renderer.getContext() || renderer.getContext().isContextLost()) {
      renderer.dispose();
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);

    const initialDir = latLngToVector3(20, 12, 1).normalize();
    const currentDir = initialDir.clone();
    const targetDir = initialDir.clone();
    const initialDist = 2.75;
    camera.position.copy(currentDir).multiplyScalar(initialDist);
    camera.lookAt(0, 0, 0);

    // Subtle deep-space starfield
    const starCount = 1100;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 14 + Math.random() * 24;
      const theta = Math.acos(2 * Math.random() - 1);
      const phi = Math.random() * Math.PI * 2;
      starPositions[i * 3] = r * Math.sin(theta) * Math.cos(phi);
      starPositions[i * 3 + 1] = r * Math.cos(theta);
      starPositions[i * 3 + 2] = r * Math.sin(theta) * Math.sin(phi);

      const tint = Math.random();
      if (tint > 0.72) {
        starColors[i * 3] = 0.45;
        starColors[i * 3 + 1] = 0.88;
        starColors[i * 3 + 2] = 0.96;
      } else if (tint > 0.45) {
        starColors[i * 3] = 0.72;
        starColors[i * 3 + 1] = 0.62;
        starColors[i * 3 + 2] = 1.0;
      } else {
        starColors[i * 3] = 0.94;
        starColors[i * 3 + 1] = 0.96;
        starColors[i * 3 + 2] = 1.0;
      }
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeom.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.08,
      vertexColors: true,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    scene.add(new THREE.Points(starGeom, starMat));

    // Earth Textures & Shader
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createEarthTextures(mapStyle, referenceDate, maxAniso);
    const subsolar = getSubsolarPoint(referenceDate);
    const sunDir = latLngToVector3(subsolar.lat, subsolar.lng, 1).normalize();

    const earthGeom = new THREE.SphereGeometry(1, 72, 54);
    const earthMat = new THREE.ShaderMaterial({
      vertexShader: EARTH_VERTEX_SHADER,
      fragmentShader: EARTH_FRAGMENT_SHADER,
      uniforms: {
        uDayMap: { value: textures.dayTexture },
        uSunDir: { value: sunDir },
        uUseTerminator: { value: daylightShading ? 1.0 : 0.0 },
      },
    });
    const earthMesh = new THREE.Mesh(earthGeom, earthMat);
    scene.add(earthMesh);

    // Global country outlines
    const baseBordersGeom = buildBordersGeometry(COUNTRIES_WITH_GEOMETRY, 1.0022);
    const baseBordersMat = new THREE.LineBasicMaterial({
      color: 0xbfefff,
      transparent: true,
      opacity: 0.22,
    });
    scene.add(new THREE.LineSegments(baseBordersGeom, baseBordersMat));

    // Optional subtle cloud layer (texture generated lazily only when clouds are enabled)
    const cloudGeom = new THREE.SphereGeometry(1.012, 48, 36);
    const cloudMat = new THREE.MeshBasicMaterial({
      map: null,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const cloudMesh = new THREE.Mesh(cloudGeom, cloudMat);
    cloudMesh.visible = false;
    scene.add(cloudMesh);

    // Highlight border groups
    const selectedBorderGroup = new THREE.Group();
    const hoverBorderGroup = new THREE.Group();
    const stateBordersGroup = new THREE.Group();
    const hoveredStateBorderGroup = new THREE.Group();
    const selectedStateBorderGroup = new THREE.Group();
    const pulseRingGroup = new THREE.Group();

    scene.add(
      selectedBorderGroup,
      hoverBorderGroup,
      stateBordersGroup,
      hoveredStateBorderGroup,
      selectedStateBorderGroup,
      pulseRingGroup
    );

    // Subtle pulsing surface ring when a specific state is clicked
    const ringGeom1 = new THREE.RingGeometry(0.01, 0.015, 36);
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: 0x75e2b0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    const ring1 = new THREE.Mesh(ringGeom1, ringMat1);

    const ringGeom2 = new THREE.RingGeometry(0.018, 0.024, 36);
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: 0x63e4ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      depthTest: false,
    });
    const ring2 = new THREE.Mesh(ringGeom2, ringMat2);
    pulseRingGroup.add(ring1, ring2);
    pulseRingGroup.visible = false;

    sceneObjectsRef.current = {
      renderer,
      camera,
      earthMat,
      cloudMesh,
      cloudTexture: null,
      selectedBorderGroup,
      hoverBorderGroup,
      stateBordersGroup,
      hoveredStateBorderGroup,
      selectedStateBorderGroup,
      pulseRingGroup,
      targetDir,
      currentDir,
      targetDist: initialDist,
      currentDist: initialDist,
      isUserInteracting: false,
      activeTextures: textures,
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    // Raycaster & Pointer Interaction
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let hoverCheckTimer = 0;
    let lastHoverCca2: string | null = null;
    let lastHoverStateId: string | null = null;

    const getHitLatLng = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(earthMesh, false);
      if (hits.length === 0) return null;
      return vector3ToLatLng(hits[0].point);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      if (sceneObjectsRef.current) {
        sceneObjectsRef.current.isUserInteracting = true;
      }
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const obj = sceneObjectsRef.current;
      if (!obj) return;

      if (isDragging) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;

        const rotSpeed = 0.0042 * Math.min(1.1, obj.currentDist / 2.2);
        const spherical = new THREE.Spherical().setFromVector3(obj.targetDir);
        spherical.theta -= dx * rotSpeed;
        spherical.phi = Math.max(0.14, Math.min(Math.PI - 0.14, spherical.phi - dy * rotSpeed));
        obj.targetDir.setFromSpherical(spherical).normalize();
        obj.currentDir.copy(obj.targetDir);
        setHoverScreen(null);
        return;
      }

      const nowMs = performance.now();
      if (nowMs - hoverCheckTimer < 36) return;
      hoverCheckTimer = nowMs;

      const latLng = getHitLatLng(e.clientX, e.clientY);
      const rect = renderer.domElement.getBoundingClientRect();
      if (!latLng) {
        if (lastHoverCca2 !== null) {
          lastHoverCca2 = null;
          setHoveredCountry(null);
        }
        if (lastHoverStateId !== null) {
          lastHoverStateId = null;
          setHoveredAdminState(null);
        }
        setHoverScreen(null);
        renderer.domElement.style.cursor = 'grab';
        return;
      }

      const selCountry = selectedCountryRef.current;
      const adminStates = countryAdminStatesRef.current;

      // Check if cursor is inside the selected country's state boundary polygons
      if (selCountry && adminStates.length > 0) {
        const hitState = findAdmin1StateAtLatLng(adminStates, latLng.lat, latLng.lng);
        if (hitState) {
          renderer.domElement.style.cursor = 'pointer';
          // Do NOT show state name tooltip on hover — keep state name hidden until clicked!
          setHoverScreen(null);
          if (lastHoverCca2 !== null) {
            lastHoverCca2 = null;
            setHoveredCountry(null);
          }
          if (hitState.id !== lastHoverStateId) {
            lastHoverStateId = hitState.id;
            setHoveredAdminState(hitState);
          }
          return;
        }
      }

      if (lastHoverStateId !== null) {
        lastHoverStateId = null;
        setHoveredAdminState(null);
      }

      const found = findCountryAtLatLng(latLng.lat, latLng.lng);
      if (found) {
        renderer.domElement.style.cursor = 'pointer';
        if (found.cca2 !== selCountry?.cca2) {
          setHoverScreen({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        } else {
          setHoverScreen(null);
        }
        if (found.cca2 !== lastHoverCca2) {
          lastHoverCca2 = found.cca2;
          setHoveredCountry(found);
        }
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoverScreen(null);
        if (lastHoverCca2 !== null) {
          lastHoverCca2 = null;
          setHoveredCountry(null);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      if (sceneObjectsRef.current) {
        sceneObjectsRef.current.isUserInteracting = false;
      }
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const moveDist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
      if (moveDist < 5) {
        const latLng = getHitLatLng(e.clientX, e.clientY);
        if (latLng) {
          const selCountry = selectedCountryRef.current;
          const adminStates = countryAdminStatesRef.current;

          // If a country is already selected and click lands inside one of its state boundaries -> select that state!
          if (selCountry && adminStates.length > 0) {
            const hitState = findAdmin1StateAtLatLng(adminStates, latLng.lat, latLng.lng);
            if (hitState) {
              onSelectStateRef.current(hitState);
              return;
            }
          }

          const hitCountry = findCountryAtLatLng(latLng.lat, latLng.lng);
          if (hitCountry) {
            onSelectCountryRef.current(hitCountry);
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const obj = sceneObjectsRef.current;
      if (!obj) return;
      obj.targetDist = Math.max(1.38, Math.min(4.5, obj.targetDist + e.deltaY * 0.0016));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resizeObs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 200);
        const h = Math.max(entry.contentRect.height, 200);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObs.observe(container);

    let animId = 0;
    let prevTime = performance.now();

    const animate = (nowMs: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (nowMs - prevTime) / 1000);
      prevTime = nowMs;

      const obj = sceneObjectsRef.current;
      if (!obj) return;

      if (autoRotateRef.current && !obj.isUserInteracting && !selectedCountryRef.current) {
        const rotAngle = dt * 0.08;
        const cosA = Math.cos(rotAngle);
        const sinA = Math.sin(rotAngle);
        const nx = obj.targetDir.x * cosA - obj.targetDir.z * sinA;
        const nz = obj.targetDir.x * sinA + obj.targetDir.z * cosA;
        obj.targetDir.set(nx, obj.targetDir.y, nz).normalize();
      }

      const damp = 1 - Math.exp(-5.4 * dt);
      obj.currentDir.lerp(obj.targetDir, damp).normalize();
      obj.currentDist += (obj.targetDist - obj.currentDist) * damp;

      camera.position.copy(obj.currentDir).multiplyScalar(obj.currentDist);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();

      cloudMesh.visible = Boolean(showCloudsRef.current && obj.cloudTexture);
      if (cloudMesh.visible) {
        cloudMesh.rotation.y += dt * 0.012;
      }

      if (pulseRingGroup.visible) {
        const t = (nowMs * 0.0022) % 1;
        ring2.scale.setScalar(0.8 + t * 1.45);
        ringMat2.opacity = (1 - t) * 0.85;
        ring1.scale.setScalar(1 + Math.sin(nowMs * 0.006) * 0.12);
      }

      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);

      scene.traverse((child) => {
        if ((child as THREE.Mesh).geometry) {
          (child as THREE.Mesh).geometry.dispose();
        }
        const mat = (child as THREE.Mesh).material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else if (mat) {
          mat.dispose();
        }
      });

      if (sceneObjectsRef.current?.activeTextures) {
        sceneObjectsRef.current.activeTextures.dayTexture.dispose();
      }
      if (sceneObjectsRef.current?.cloudTexture) {
        sceneObjectsRef.current.cloudTexture.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneObjectsRef.current = null;
    };
  }, [webglFailed]);

  // Lazy-generate cloud texture only when the user enables the cloud layer
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj || !showClouds) return;
    if (!obj.cloudTexture) {
      const tex = createCloudTexture();
      obj.cloudTexture = tex;
      const mat = obj.cloudMesh.material as THREE.MeshBasicMaterial;
      mat.map = tex;
      mat.needsUpdate = true;
    }
  }, [showClouds, webglFailed]);

  // Regenerate Earth textures when mapStyle changes
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj) return;
    const maxAniso = obj.renderer.capabilities.getMaxAnisotropy();
    const nextTex = createEarthTextures(mapStyle, referenceDate, maxAniso);
    const oldTex = obj.activeTextures;
    obj.earthMat.uniforms.uDayMap.value = nextTex.dayTexture;
    obj.activeTextures = nextTex;
    if (oldTex) {
      oldTex.dayTexture.dispose();
    }
  }, [mapStyle]);

  // Toggle solar terminator shading vs full illumination
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj) return;
    obj.earthMat.uniforms.uUseTerminator.value = daylightShading ? 1.0 : 0.0;
  }, [daylightShading]);

  // Step zoom from clean corner buttons
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj || !zoomStepSignal) return;
    obj.targetDist = Math.max(1.38, Math.min(4.5, obj.targetDist + zoomStepSignal.delta));
  }, [zoomStepSignal]);

  // Update sun direction continuously
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj) return;
    const subsolar = getSubsolarPoint(referenceDate);
    obj.earthMat.uniforms.uSunDir.value
      .copy(latLngToVector3(subsolar.lat, subsolar.lng, 1))
      .normalize();
  }, [referenceDate]);

  // Hovered country highlight border
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj) return;
    disposeGroupChildren(obj.hoverBorderGroup);
    if (hoveredCountry && hoveredCountry.cca2 !== selectedCountry?.cca2 && hoveredCountry.polygons.length > 0) {
      const geom = buildBordersGeometry([hoveredCountry], 1.0045);
      const mat = new THREE.LineBasicMaterial({
        color: 0xa58bff,
        transparent: true,
        opacity: 0.85,
      });
      obj.hoverBorderGroup.add(new THREE.LineSegments(geom, mat));
    }
  }, [hoveredCountry, selectedCountry]);

  // Render state boundaries inside the selected country (ONLY boundaries, no names)
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj) return;
    disposeGroupChildren(obj.stateBordersGroup);
    if (selectedCountry && countryAdminStates.length > 0) {
      const geom = buildAdmin1BordersGeometry(countryAdminStates, 1.0052);
      const mat = new THREE.LineBasicMaterial({
        color: 0xc2f0ff,
        transparent: true,
        opacity: 0.55,
      });
      obj.stateBordersGroup.add(new THREE.LineSegments(geom, mat));
    }
  }, [selectedCountry, countryAdminStates]);

  // Subtle boundary highlight when hovering over a state region (no name shown)
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj) return;
    disposeGroupChildren(obj.hoveredStateBorderGroup);
    if (hoveredAdminState && hoveredAdminState.id !== selectedState?.id) {
      const geom = buildAdmin1BordersGeometry([hoveredAdminState], 1.0068);
      const mat = new THREE.LineBasicMaterial({
        color: 0xa58bff,
        transparent: true,
        opacity: 0.95,
      });
      obj.hoveredStateBorderGroup.add(new THREE.LineSegments(geom, mat));
    }
  }, [hoveredAdminState, selectedState]);

  // Glowing boundary + camera zoom when a country or specific state region is clicked
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj) return;

    disposeGroupChildren(obj.selectedBorderGroup);
    disposeGroupChildren(obj.selectedStateBorderGroup);

    if (selectedCountry) {
      if (selectedCountry.polygons.length > 0) {
        const innerGeom = buildBordersGeometry([selectedCountry], 1.006);
        const innerMat = new THREE.LineBasicMaterial({
          color: 0x63e4ee,
          transparent: true,
          opacity: 1,
        });
        obj.selectedBorderGroup.add(new THREE.LineSegments(innerGeom, innerMat));
      }

      // If a state region is clicked, highlight its exact Admin-1 polygon boundary!
      const matchedAdmin = selectedState
        ? countryAdminStates.find(
            (s) =>
              s.id === selectedState.id ||
              s.name.toLowerCase() === selectedState.name.toLowerCase()
          )
        : undefined;

      if (matchedAdmin) {
        const stGeom = buildAdmin1BordersGeometry([matchedAdmin], 1.0076);
        const stMat = new THREE.LineBasicMaterial({
          color: 0x75e2b0,
          transparent: true,
          opacity: 1,
        });
        obj.selectedStateBorderGroup.add(new THREE.LineSegments(stGeom, stMat));
      }

      const targetLat = selectedState ? selectedState.lat : selectedCountry.lat;
      const targetLng = selectedState ? selectedState.lng : selectedCountry.lng;

      if (selectedState) {
        const pos = latLngToVector3(targetLat, targetLng, 1.015);
        obj.pulseRingGroup.position.copy(pos);
        obj.pulseRingGroup.lookAt(pos.clone().multiplyScalar(2));
        obj.pulseRingGroup.visible = true;
      } else {
        obj.pulseRingGroup.visible = false;
      }

      obj.targetDir.copy(clampDirLatitude(latLngToVector3(targetLat, targetLng, 1)));
      if (selectedState) {
        obj.targetDist = 1.78;
      } else {
        obj.targetDist =
          selectedCountry.area > 4_000_000
            ? 2.65
            : selectedCountry.area > 500_000
              ? 2.32
              : selectedCountry.area < 40_000
                ? 1.88
                : 2.12;
      }
    } else {
      obj.pulseRingGroup.visible = false;
    }
  }, [selectedCountry, selectedState, countryAdminStates]);

  // External fly-to target
  useEffect(() => {
    const obj = sceneObjectsRef.current;
    if (!obj || !flyToTarget) return;
    obj.targetDir.copy(clampDirLatitude(latLngToVector3(flyToTarget.lat, flyToTarget.lng, 1)));
    if (flyToTarget.distance) {
      obj.targetDist = flyToTarget.distance;
    }
  }, [flyToTarget]);

  // Camera reset
  useEffect(() => {
    if (resetSignal === 0) return;
    const obj = sceneObjectsRef.current;
    if (!obj) return;
    obj.targetDir.copy(latLngToVector3(20, 12, 1).normalize());
    obj.targetDist = 2.75;
  }, [resetSignal]);

  const hoveredTime = useMemo(() => {
    if (!hoveredCountry) return '';
    return formatClockInZone(referenceDate, hoveredCountry.primaryTimezone, use24h);
  }, [hoveredCountry, referenceDate, use24h]);

  if (webglFailed) {
    return (
      <CanvasGlobeFallback
        referenceDate={referenceDate}
        use24h={use24h}
        selectedCountry={selectedCountry}
        selectedState={selectedState}
        countryAdminStates={countryAdminStates}
        autoRotate={autoRotate}
        daylightShading={daylightShading}
        resetSignal={resetSignal}
        zoomStepSignal={zoomStepSignal}
        flyToTarget={flyToTarget}
        onSelectCountry={onSelectCountry}
        onSelectState={onSelectState}
      />
    );
  }

  return (
    <div ref={containerRef} className="relative w-full h-full select-none overflow-hidden">
      {/* Hover Tooltip ONLY for countries (never reveals state names before clicking) */}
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
