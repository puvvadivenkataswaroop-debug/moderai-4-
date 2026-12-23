import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Cloud, ShieldCheck } from 'lucide-react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createFloorReflectionTexture,
  createGlowDiscTexture,
  createImageCardTexture,
  createLightRayTexture,
  detectWebGLCapabilities,
} from '../utils/launchSceneAssets';
import {
  computeCameraPose,
  computeOrbitalCardTransform,
  computeShieldEmergence,
} from '../utils/launchSceneLogic';
import { BrandMark } from './BrandMark';

interface LaunchScreen3DProps {
  onLaunch: () => void;
}

const TITLE_WORDS = ['CLOUD', 'BASED', 'IMAGE', 'MODERATION'];

// Pre-allocated scratch helpers (zero GC inside render loop)
const _tmpVec = new THREE.Vector3();

function createShieldShape(width: number, height: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width / 2;
  const hh = height / 2;
  s.moveTo(0, hh);
  s.bezierCurveTo(hw * 0.42, hh * 0.96, hw * 0.78, hh * 0.78, hw, hh * 0.62);
  s.lineTo(hw, hh * 0.08);
  s.bezierCurveTo(hw * 0.96, -hh * 0.48, hw * 0.48, -hh * 0.82, 0, -hh);
  s.bezierCurveTo(-hw * 0.48, -hh * 0.82, -hw * 0.96, -hh * 0.48, -hw, hh * 0.08);
  s.lineTo(-hw, hh * 0.62);
  s.bezierCurveTo(-hw * 0.78, hh * 0.78, -hw * 0.42, hh * 0.96, 0, hh);
  return s;
}

function createCheckmarkShape(): THREE.Shape {
  const s = new THREE.Shape();
  // Crisp geometric checkmark centered in shield interior
  s.moveTo(-0.33, 0.02);
  s.lineTo(-0.22, -0.09);
  s.lineTo(-0.07, -0.24);
  s.lineTo(0.36, 0.22);
  s.lineTo(0.25, 0.33);
  s.lineTo(-0.07, -0.01);
  s.lineTo(-0.22, 0.13);
  s.closePath();
  return s;
}

function WebGLFallbackVisual({ launching }: { launching: boolean }) {
  return (
    <div
      className={`absolute inset-0 flex items-center justify-center overflow-hidden pointer-events-none transition-transform duration-1000 ease-out ${
        launching ? 'scale-150 opacity-0' : 'scale-100 opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, rgba(59,130,246,0.22) 0%, rgba(139,92,246,0.14) 28%, #060916 68%)',
      }}
      aria-hidden="true"
    >
      {/* Faint concentric radar rings */}
      <div className="relative w-[min(78vw,560px)] h-[min(78vw,560px)] -mt-24 flex items-center justify-center">
        <div
          className="absolute inset-0 rounded-full border border-[#3B82F6]/30"
          style={{ transform: 'rotateX(68deg)' }}
        />
        <div
          className="absolute inset-10 rounded-full border-2 border-[#22D3EE]/35"
          style={{ transform: 'rotateX(68deg)' }}
        />
        <div
          className="absolute inset-20 rounded-full border border-[#8B5CF6]/40"
          style={{ transform: 'rotateX(68deg)' }}
        />
        {/* Stylized glowing cloud + emerging shield */}
        <div className="relative flex flex-col items-center">
          <div className="mb-[-26px] z-10 w-24 h-24 rounded-2xl bg-[#0B1739] border border-[#22D3EE]/60 shadow-[0_0_50px_rgba(34,211,238,0.45)] flex items-center justify-center">
            <ShieldCheck className="w-12 h-12 text-[#22D3EE]" />
            <Check className="w-5 h-5 text-white absolute" />
          </div>
          <div className="w-60 h-32 rounded-full bg-gradient-to-br from-[#3B82F6]/45 via-[#1E3A8A]/70 to-[#8B5CF6]/45 border border-[#60A5FA]/40 shadow-[0_0_80px_rgba(59,130,246,0.45),0_0_120px_rgba(139,92,246,0.3)] flex items-center justify-center">
            <Cloud className="w-20 h-20 text-white/85" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function LaunchScreen3D({ onLaunch }: LaunchScreen3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const onLaunchRef = useRef(onLaunch);
  onLaunchRef.current = onLaunch;

  const launchActiveRef = useRef(false);
  const launchStartRef = useRef<number | null>(null);
  const [webglReady, setWebglReady] = useState(true);
  const [launching, setLaunching] = useState(false);

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const caps = detectWebGLCapabilities();
    if (!caps.supported) {
      setWebglReady(false);
      return;
    }

    const { isSoftwareGl } = caps;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglReady(false);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor('#060916', 1);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    // Scene & horizon-matched deep navy fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060916');
    scene.fog = new THREE.FogExp2('#060916', 0.052);

    // Procedural Studio Environment Map for crisp metallic & glass reflections on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 80);
    camera.position.set(0, 0.7, 9.4);
    camera.lookAt(0, 0.46, 0);

    // Lighting rig: balanced key + cool hemisphere + vivid electric blue & purple neon rims
    const hemiLight = new THREE.HemisphereLight('#60a5fa', '#0b0f26', 0.52);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#e2e8f0', 1.35);
    keyLight.position.set(4.5, 6.5, 6.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 22;
      keyLight.shadow.camera.left = -6;
      keyLight.shadow.camera.right = 6;
      keyLight.shadow.camera.top = 6;
      keyLight.shadow.camera.bottom = -6;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const blueLight = new THREE.PointLight('#3b82f6', 28, 18, 1.4);
    blueLight.position.set(-3.4, 0.5, 2.8);
    scene.add(blueLight);

    const purpleLight = new THREE.PointLight('#8b5cf6', 32, 18, 1.4);
    purpleLight.position.set(3.6, 1.2, -1.8);
    scene.add(purpleLight);

    const cyanAccent = new THREE.PointLight('#22d3ee', 22, 14, 1.5);
    cyanAccent.position.set(0, 2.6, 2.8);
    scene.add(cyanAccent);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t);
      return t;
    };

    // Procedural glow & ray textures
    const blueGlowTex = trackTex(createGlowDiscTexture('#e0f2fe', 'rgba(59,130,246,0.65)', '#1d4ed8'));
    const purpleGlowTex = trackTex(createGlowDiscTexture('#f5f3ff', 'rgba(139,92,246,0.58)', '#5b21b6'));
    const cyanGlowTex = trackTex(createGlowDiscTexture('#ffffff', 'rgba(34,211,238,0.78)', '#0891b2'));
    const particleTex = trackTex(createGlowDiscTexture('#ffffff', 'rgba(186,230,253,0.75)', '#3b82f6', 64));
    const rayBlueTex = trackTex(createLightRayTexture('#38bdf8'));
    const rayPurpleTex = trackTex(createLightRayTexture('#a78bfa'));

    // Master hero assembly positioned slightly above center to leave clean room for bottom title & button
    const heroGroup = new THREE.Group();
    heroGroup.position.set(0, 0.42, 0);
    scene.add(heroGroup);

    // === 1. FUTURISTIC 3D CLOUD (composite sculpted cosmic glass group) ===
    const cloudGroup = new THREE.Group();
    cloudGroup.position.set(0, 0.05, 0);
    heroGroup.add(cloudGroup);

    const cloudOuterMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#1e40af',
        emissive: '#1d4ed8',
        emissiveIntensity: 0.48,
        roughness: 0.22,
        metalness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.14,
        envMapIntensity: 0.55,
      })
    );

    const cloudVioletMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#312e81',
        emissive: '#6d28d9',
        emissiveIntensity: 0.52,
        roughness: 0.24,
        metalness: 0.36,
        clearcoat: 0.95,
        clearcoatRoughness: 0.16,
        envMapIntensity: 0.52,
      })
    );

    // Sculpted overlapping organic-futuristic cloud lobes
    const lobeGeo = trackGeo(new THREE.SphereGeometry(1, 32, 24));
    const lobes: Array<{ pos: [number, number, number]; scale: [number, number, number]; violet?: boolean }> = [
      { pos: [0, 0.42, 0], scale: [1.32, 1.02, 0.96] },
      { pos: [-1.08, 0.04, 0.08], scale: [0.95, 0.78, 0.82], violet: true },
      { pos: [1.12, 0.02, 0.04], scale: [0.98, 0.82, 0.84] },
      { pos: [-0.56, 0.56, -0.18], scale: [0.84, 0.74, 0.72] },
      { pos: [0.58, 0.52, -0.16], scale: [0.82, 0.72, 0.7], violet: true },
      { pos: [-1.72, -0.22, -0.05], scale: [0.62, 0.5, 0.58] },
      { pos: [1.74, -0.22, -0.06], scale: [0.62, 0.5, 0.56], violet: true },
      { pos: [0, -0.24, 0.16], scale: [1.92, 0.42, 0.78] },
    ];

    for (const l of lobes) {
      const m = new THREE.Mesh(lobeGeo, l.violet ? cloudVioletMat : cloudOuterMat);
      m.position.set(l.pos[0], l.pos[1], l.pos[2]);
      m.scale.set(l.scale[0], l.scale[1], l.scale[2]);
      cloudGroup.add(m);
    }

    // Machined brushed-titanium base collar grounding the cloud silhouette
    const collarGeo = trackGeo(new THREE.CylinderGeometry(1.78, 1.98, 0.14, 48, 1, true));
    const collarMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#475569',
        metalness: 0.9,
        roughness: 0.22,
        envMapIntensity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    const collarMesh = new THREE.Mesh(collarGeo, collarMat);
    collarMesh.position.set(0, -0.58, 0);
    cloudGroup.add(collarMesh);

    // Neon equatorial emitter ring beneath the cloud
    const baseGlowRingGeo = trackGeo(new THREE.TorusGeometry(1.94, 0.036, 16, 80));
    const baseGlowRingMat = trackMat(
      new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.95 })
    );
    const baseGlowRing = new THREE.Mesh(baseGlowRingGeo, baseGlowRingMat);
    baseGlowRing.rotation.x = Math.PI / 2;
    baseGlowRing.position.set(0, -0.62, 0);
    cloudGroup.add(baseGlowRing);

    // Inner luminous core seam glow peeking between lobes
    const coreGlowSprite = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: cyanGlowTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        })
      )
    );
    coreGlowSprite.scale.set(4.6, 2.8, 1);
    coreGlowSprite.position.set(0, 0.05, 0.35);
    cloudGroup.add(coreGlowSprite);

    // Backlit additive blue & purple neon halo sprites framing the cloud
    const blueHalo = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: blueGlowTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      )
    );
    blueHalo.scale.set(8.6, 5.8, 1);
    blueHalo.position.set(-1.1, 0.2, -1.6);
    cloudGroup.add(blueHalo);

    const purpleHalo = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: purpleGlowTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.82,
          depthWrite: false,
        })
      )
    );
    purpleHalo.scale.set(8.2, 5.6, 1);
    purpleHalo.position.set(1.2, 0.45, -1.8);
    cloudGroup.add(purpleHalo);

    // === 2. GLOWING CIRCULAR SCANNING RINGS & VOLUMETRIC PULSE ===
    const scannerGroup = new THREE.Group();
    scannerGroup.position.set(0, 0.22, 0);
    heroGroup.add(scannerGroup);

    const outerRingGeo = trackGeo(new THREE.TorusGeometry(3.18, 0.026, 12, 96));
    const outerRingMat = trackMat(
      new THREE.MeshBasicMaterial({ color: '#3b82f6', transparent: true, opacity: 0.85 })
    );
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = Math.PI * 0.44;
    outerRing.rotation.y = 0.18;
    scannerGroup.add(outerRing);

    const midRingGeo = trackGeo(new THREE.TorusGeometry(2.68, 0.032, 12, 88));
    const midRingMat = trackMat(
      new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.9 })
    );
    const midRing = new THREE.Mesh(midRingGeo, midRingMat);
    midRing.rotation.x = Math.PI * 0.52;
    midRing.rotation.y = -0.26;
    scannerGroup.add(midRing);

    const violetRingGeo = trackGeo(new THREE.TorusGeometry(3.55, 0.02, 10, 96));
    const violetRingMat = trackMat(
      new THREE.MeshBasicMaterial({ color: '#8b5cf6', transparent: true, opacity: 0.68 })
    );
    const violetRing = new THREE.Mesh(violetRingGeo, violetRingMat);
    violetRing.rotation.x = Math.PI * 0.36;
    violetRing.rotation.z = 0.32;
    scannerGroup.add(violetRing);

    // Segmented arc ticks orbiting the scanner perimeter
    const arcGeo = trackGeo(new THREE.TorusGeometry(2.92, 0.042, 8, 24, Math.PI * 0.26));
    const arcMat = trackMat(
      new THREE.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: 0.88 })
    );
    const arcGroup = new THREE.Group();
    arcGroup.rotation.x = Math.PI * 0.47;
    for (let i = 0; i < 4; i++) {
      const arc = new THREE.Mesh(arcGeo, arcMat);
      arc.rotation.z = (i * Math.PI) / 2;
      arcGroup.add(arc);
    }
    scannerGroup.add(arcGroup);

    // Expanding radial scan pulse ring
    const pulseRingGeo = trackGeo(new THREE.RingGeometry(1.4, 1.56, 72));
    const pulseRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const pulseRing = new THREE.Mesh(pulseRingGeo, pulseRingMat);
    pulseRing.rotation.x = Math.PI / 2;
    pulseRing.position.set(0, -0.35, 0);
    scannerGroup.add(pulseRing);

    // === 3. 3D SECURITY SHIELD WITH GLOWING CHECKMARK (emerges proudly forward of cloud) ===
    const shieldGroup = new THREE.Group();
    shieldGroup.position.set(0, 1.35, 0.72);
    heroGroup.add(shieldGroup);

    const outerShieldShape = createShieldShape(1.56, 1.88);
    const outerShieldGeo = trackGeo(
      new THREE.ExtrudeGeometry(outerShieldShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.055,
        bevelSize: 0.055,
        bevelSegments: 4,
      })
    );
    outerShieldGeo.center();

    const shieldFrameMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#22d3ee',
        metalness: 0.85,
        roughness: 0.18,
        clearcoat: 1.0,
        emissive: '#0891b2',
        emissiveIntensity: 0.75,
        envMapIntensity: 0.65,
      })
    );
    const shieldFrame = new THREE.Mesh(outerShieldGeo, shieldFrameMat);
    shieldGroup.add(shieldFrame);

    // Inner deep navy optical shield face for razor-sharp checkmark contrast
    const innerShieldShape = createShieldShape(1.3, 1.58);
    const innerShieldGeo = trackGeo(
      new THREE.ExtrudeGeometry(innerShieldShape, {
        depth: 0.09,
        bevelEnabled: true,
        bevelThickness: 0.024,
        bevelSize: 0.024,
        bevelSegments: 3,
      })
    );
    innerShieldGeo.center();

    const shieldCoreMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#071538',
        emissive: '#1e3a8a',
        emissiveIntensity: 0.85,
        roughness: 0.12,
        metalness: 0.3,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 0.45,
      })
    );
    const shieldCore = new THREE.Mesh(innerShieldGeo, shieldCoreMat);
    shieldCore.position.z = 0.078;
    shieldGroup.add(shieldCore);

    // Sculpted 3D glowing checkmark emerging proud from shield center
    const checkGeo = trackGeo(
      new THREE.ExtrudeGeometry(createCheckmarkShape(), {
        depth: 0.1,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.024,
        bevelSegments: 3,
      })
    );
    checkGeo.center();
    const checkMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f0fdfa',
      })
    );
    const checkMesh = new THREE.Mesh(checkGeo, checkMat);
    checkMesh.position.set(0.02, 0.05, 0.2);
    shieldGroup.add(checkMesh);

    // Crisp cyan halo right behind checkmark & shield rim
    const shieldAuraMat = trackMat(
      new THREE.SpriteMaterial({
        map: cyanGlowTex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    const shieldAura = new THREE.Sprite(shieldAuraMat);
    shieldAura.scale.set(3.4, 3.4, 1);
    shieldAura.position.set(0, 0.05, 0.02);
    shieldGroup.add(shieldAura);

    // === 4. ANIMATED IMAGE CARDS FLYING TOWARDS THE CLOUD ===
    const CARD_COUNT = 8;
    const cardPlaneGeo = trackGeo(new THREE.PlaneGeometry(1.18, 0.8));
    const cardBorderGeo = trackGeo(new THREE.PlaneGeometry(1.26, 0.88));
    const cardMeshes: Array<{
      group: THREE.Group;
      faceMat: THREE.MeshBasicMaterial;
      borderMat: THREE.MeshBasicMaterial;
      speed: number;
      phase: number;
    }> = [];

    const cardsGroup = new THREE.Group();
    heroGroup.add(cardsGroup);

    for (let i = 0; i < CARD_COUNT; i++) {
      const tex = trackTex(createImageCardTexture(i, maxAnisotropy));
      const g = new THREE.Group();

      const borderMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#22d3ee' : '#a78bfa',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.75,
        })
      );
      const borderMesh = new THREE.Mesh(cardBorderGeo, borderMat);
      borderMesh.position.z = -0.01;
      g.add(borderMesh);

      const faceMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: tex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.92,
        })
      );
      const faceMesh = new THREE.Mesh(cardPlaneGeo, faceMat);
      g.add(faceMesh);

      cardsGroup.add(g);
      cardMeshes.push({
        group: g,
        faceMat,
        borderMat,
        speed: 0.145 + (i % 3) * 0.018,
        phase: i / CARD_COUNT,
      });
    }

    // === 5. VOLUMETRIC LIGHT RAYS ===
    const raysGroup = new THREE.Group();
    raysGroup.position.set(0, 0.1, -1.6);
    heroGroup.add(raysGroup);

    const rayGeo = trackGeo(new THREE.PlaneGeometry(2.4, 9.5));
    const raySpecs = [
      { x: -1.8, zRot: -0.34, tex: rayBlueTex, op: 0.24 },
      { x: 0, zRot: 0.04, tex: rayBlueTex, op: 0.28 },
      { x: 1.9, zRot: 0.36, tex: rayPurpleTex, op: 0.26 },
      { x: -0.8, zRot: -0.18, tex: rayPurpleTex, op: 0.18 },
      { x: 0.95, zRot: 0.16, tex: rayBlueTex, op: 0.19 },
    ];
    for (const rs of raySpecs) {
      const rm = trackMat(
        new THREE.MeshBasicMaterial({
          map: rs.tex,
          transparent: true,
          opacity: rs.op,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const mesh = new THREE.Mesh(rayGeo, rm);
      mesh.position.set(rs.x, 1.4, 0);
      mesh.rotation.z = rs.zRot;
      raysGroup.add(mesh);
    }

    // === 6. REFLECTIVE FLOOR PLANE & RADAR GRID (blends seamlessly into dark navy fog) ===
    const floorTex = trackTex(createFloorReflectionTexture(maxAnisotropy));
    const floorGeo = trackGeo(new THREE.PlaneGeometry(18, 18));
    const floorMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: floorTex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -2.15, 0);
    scene.add(floorMesh);

    // Subtle dark metallic reflection mirror beneath radar markings (low envMap so no flat gray horizon)
    const obsidianGeo = trackGeo(new THREE.CircleGeometry(15, 64));
    const obsidianMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#040714',
        roughness: 0.45,
        metalness: 0.42,
        envMapIntensity: 0.12,
      })
    );
    const obsidianFloor = new THREE.Mesh(obsidianGeo, obsidianMat);
    obsidianFloor.rotation.x = -Math.PI / 2;
    obsidianFloor.position.set(0, -2.2, 0);
    scene.add(obsidianFloor);

    // === 7. FLOATING DEPTH PARTICLES ===
    const PARTICLE_COUNT = 320;
    const pPositions = new Float32Array(PARTICLE_COUNT * 3);
    const pColors = new Float32Array(PARTICLE_COUNT * 3);
    const pBaseY = new Float32Array(PARTICLE_COUNT);
    const pSpeeds = new Float32Array(PARTICLE_COUNT);
    const palette = [
      new THREE.Color('#3b82f6'),
      new THREE.Color('#22d3ee'),
      new THREE.Color('#8b5cf6'),
      new THREE.Color('#f8fafc'),
    ];

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const r = 2.6 + Math.random() * 11.5;
      const theta = Math.random() * Math.PI * 2;
      const py = (Math.random() - 0.38) * 8.2;
      pPositions[i * 3] = Math.cos(theta) * r;
      pPositions[i * 3 + 1] = py;
      pPositions[i * 3 + 2] = Math.sin(theta) * r * 0.85 - 1.2;
      pBaseY[i] = py;
      pSpeeds[i] = 0.25 + Math.random() * 0.75;
      const c = palette[i % palette.length];
      pColors[i * 3] = c.r;
      pColors[i * 3 + 1] = c.g;
      pColors[i * 3 + 2] = c.b;
    }

    const particleGeo = trackGeo(new THREE.BufferGeometry());
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));

    const particleMat = trackMat(
      new THREE.PointsMaterial({
        size: 0.14,
        map: particleTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer parallax tracking
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
      pointer.tx = nx;
      pointer.ty = ny;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglReady(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    const startTime = lastTime;
    let completedLaunch = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsed = (now - startTime) / 1000;

      // Damped pointer parallax
      pointer.x = THREE.MathUtils.damp(pointer.x, pointer.tx, 4.0, dt);
      pointer.y = THREE.MathUtils.damp(pointer.y, pointer.ty, 4.0, dt);

      // Launch warp progress
      let launchProgress = 0;
      if (launchActiveRef.current) {
        if (launchStartRef.current === null) launchStartRef.current = now;
        const launchDur = reducedMotion ? 320 : 1080;
        launchProgress = Math.min(1, (now - launchStartRef.current) / launchDur);
        if (launchProgress >= 1 && !completedLaunch) {
          completedLaunch = true;
          onLaunchRef.current();
          return;
        }
      }

      // 1. Floating cloud hover & breathing glow
      cloudGroup.position.y = 0.05 + Math.sin(elapsed * 1.15) * 0.07;
      cloudGroup.rotation.y = Math.sin(elapsed * 0.42) * 0.06;
      blueHalo.material.opacity = 0.72 + Math.sin(elapsed * 1.8) * 0.1;
      purpleHalo.material.opacity = 0.68 + Math.cos(elapsed * 1.55) * 0.1;

      // 2. Scanning ring gimbal rotations + expanding pulse wave
      const ringSpeedMul = 1 + launchProgress * 4.5;
      outerRing.rotation.z = elapsed * 0.38 * ringSpeedMul;
      midRing.rotation.z = -elapsed * 0.56 * ringSpeedMul;
      violetRing.rotation.y = elapsed * 0.32 * ringSpeedMul;
      arcGroup.rotation.z = elapsed * 0.68 * ringSpeedMul;

      const pulsePhase = (elapsed * 0.55) % 1;
      pulseRing.scale.setScalar(0.85 + pulsePhase * 2.1);
      pulseRingMat.opacity = (1 - pulsePhase) * 0.52;

      // 3. Emerging 3D security shield with glowing checkmark
      const shieldState = computeShieldEmergence(elapsed);
      shieldGroup.position.y = shieldState.offsetY;
      shieldGroup.scale.setScalar(shieldState.scale * (1 + launchProgress * 0.35));
      shieldGroup.rotation.y = shieldState.tiltY;
      shieldAuraMat.opacity = shieldState.glowOpacity * (1 - launchProgress * 0.4);

      // 4. Orbiting image cards flying into the cloud & scanning rings
      for (let i = 0; i < cardMeshes.length; i++) {
        const cm = cardMeshes[i];
        const cycle = (cm.phase + elapsed * cm.speed) % 1;
        const st = computeOrbitalCardTransform(cycle, i, cardMeshes.length);
        cm.group.position.set(st.position.x, st.position.y, st.position.z);
        cm.group.rotation.set(st.rotation.x, st.rotation.y, st.rotation.z);
        cm.group.scale.setScalar(st.scale);
        const fadeLaunch = 1 - launchProgress * 0.85;
        cm.faceMat.opacity = st.opacity * 0.94 * fadeLaunch;
        cm.borderMat.opacity = st.opacity * (0.52 + st.scanIntensity * 0.48) * fadeLaunch;
        cm.borderMat.color.set(st.scanIntensity > 0.4 ? '#67e8f9' : i % 2 === 0 ? '#3b82f6' : '#a78bfa');
      }

      // 5. Gentle volumetric ray drift
      raysGroup.rotation.z = Math.sin(elapsed * 0.25) * 0.04;

      // 6. Floating particles drift
      const posAttr = particleGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        arr[i * 3 + 1] = pBaseY[i] + Math.sin(elapsed * pSpeeds[i] + i) * 0.28;
      }
      posAttr.needsUpdate = true;
      particles.rotation.y = elapsed * 0.025;

      // 7. Smooth camera framing + launch zoom-through
      const pose = computeCameraPose({
        elapsedSec: elapsed,
        pointerX: pointer.x,
        pointerY: pointer.y,
        launchProgress,
        aspect: camera.aspect,
        reducedMotion,
      });
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
      _tmpVec.set(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
      camera.lookAt(_tmpVec);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      // Draw first frame promptly then pace cleanly
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [reducedMotion]);

  function handleLaunchClick() {
    if (launchActiveRef.current) return;
    launchActiveRef.current = true;
    setLaunching(true);
    // Guarantee transition completes cleanly even if WebGL fallback is active
    if (!webglReady) {
      window.setTimeout(() => onLaunchRef.current(), reducedMotion ? 260 : 780);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: launching ? 0 : 1 }}
      transition={{ duration: launching ? 0.65 : 0.75, delay: launching ? 0.42 : 0, ease: [0.16, 1, 0.3, 1] }}
      role="region"
      aria-label="Cloud Based Image Moderation Launch Screen"
      className="fixed inset-0 z-[100] bg-[#060916] overflow-hidden select-none"
    >
      {/* Dedicated empty container for Three.js WebGL canvas */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Graceful fallback if WebGL is unavailable */}
      {!webglReady && <WebGLFallbackVisual launching={launching} />}

      {/* Atmospheric vignette overlay (no backdrop-blur over WebGL) */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 40%, rgba(6,9,22,0) 32%, rgba(6,9,22,0.52) 78%, rgba(6,9,22,0.88) 100%), linear-gradient(180deg, rgba(6,9,22,0.45) 0%, rgba(6,9,22,0) 22%, rgba(6,9,22,0.12) 56%, rgba(6,9,22,0.86) 82%, rgba(6,9,22,0.96) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Minimal top-left brand emblem (leaves central 3D viewport 100% open) */}
      <header className="relative z-10 px-6 sm:px-10 pt-6 flex items-center justify-between">
        <div className="inline-flex items-center gap-2.5">
          <BrandMark />
          <span className="font-semibold text-sm tracking-[0.14em] text-[#F8FAFC]">MODERAI</span>
        </div>
        <span className="text-[11px] font-medium tracking-[0.2em] uppercase text-slate-400">
          AWS Rekognition Pipeline
        </span>
      </header>

      {/* Bottom-centered cinematic title reveal, tagline & launch button */}
      <div className="absolute inset-x-0 bottom-0 z-10 px-5 sm:px-8 pb-8 sm:pb-12 flex flex-col items-center text-center gap-4 sm:gap-5">
        <h1
          className="flex flex-wrap items-center justify-center gap-x-3 sm:gap-x-4 gap-y-1 text-[clamp(1.7rem,4.6vw,3.6rem)] font-bold leading-[1.06] tracking-[0.06em] text-[#F8FAFC] uppercase"
          style={{ textShadow: '0 0 36px rgba(59,130,246,0.42), 0 0 12px rgba(139,92,246,0.28)' }}
        >
          {TITLE_WORDS.map((word, idx) => (
            <span key={word} className="inline-block overflow-hidden">
              <motion.span
                initial={reducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: '105%' }}
                animate={{ opacity: launching ? 0 : 1, y: launching ? -14 : 0 }}
                transition={{
                  duration: launching ? 0.35 : 0.72,
                  delay: launching ? idx * 0.03 : 0.25 + idx * 0.11,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="inline-block"
              >
                {word}
              </motion.span>
            </span>
          ))}
        </h1>

        <motion.p
          initial={reducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
          animate={{ opacity: launching ? 0 : 1, y: launching ? -8 : 0 }}
          transition={{ duration: launching ? 0.3 : 0.65, delay: launching ? 0 : 0.75, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-xl text-sm sm:text-base text-slate-300 tracking-wide leading-relaxed"
        >
          Intelligent Cloud-Powered Image Safety and Content Moderation
        </motion.p>

        <motion.div
          initial={reducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: launching ? 0 : 1, y: launching ? 10 : 0, scale: launching ? 1.06 : 1 }}
          transition={{ duration: launching ? 0.35 : 0.6, delay: launching ? 0 : 0.95, ease: [0.16, 1, 0.3, 1] }}
          className="pt-1"
        >
          <button
            type="button"
            onClick={handleLaunchClick}
            disabled={launching}
            className="group relative inline-flex items-center gap-3 px-8 sm:px-10 py-3.5 sm:py-4 rounded-xl text-xs sm:text-sm font-semibold tracking-[0.18em] uppercase text-white overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] focus-visible:ring-offset-2 focus-visible:ring-offset-[#060916] transition-all duration-300 hover:scale-[1.03] active:scale-[0.98]"
            style={{
              background: 'linear-gradient(125deg, #2563EB 0%, #3B82F6 45%, #7C3AED 100%)',
              boxShadow:
                '0 0 28px rgba(59,130,246,0.45), 0 0 56px rgba(139,92,246,0.28), inset 0 1px 0 rgba(255,255,255,0.28)',
            }}
          >
            {/* Specular hover sweep */}
            <span
              className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-out"
              style={{
                background:
                  'linear-gradient(105deg, transparent 20%, rgba(255,255,255,0.32) 50%, transparent 80%)',
              }}
              aria-hidden="true"
            />
            <span className="relative">Launch Application</span>
            <ArrowRight
              className="relative w-4 h-4 transition-transform duration-300 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </button>
        </motion.div>
      </div>
    </motion.div>
  );
}
