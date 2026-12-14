import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { motion } from 'framer-motion';

/**
 * Interactive WebGL 3D Luxury Supercar Showcase (Three.js)
 * Renders a solid, studio-lit metallic supercar on a champagne-gold turntable.
 */
export default function Hero3DShowcase() {
  const mountRef = useRef(null);
  const pointerRef = useRef({ dragging: false, lastX: 0, lastY: 0, targetYaw: 0.65, targetPitch: 0.18 });
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 500;

    // Scene & Camera
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 1.35, 6.2);
    camera.lookAt(0, 0.25, 0);

    // Renderer (transparent background to blend seamlessly into hero)
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);

    // Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x222222, 1.3);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const goldRimLight = new THREE.DirectionalLight(0xe5c76b, 2.2);
    goldRimLight.position.set(-5, 3, -4);
    scene.add(goldRimLight);

    const fillLight = new THREE.PointLight(0xd4af37, 1.8, 15);
    fillLight.position.set(2.5, 1.5, 3.5);
    scene.add(fillLight);

    // Materials (Luxoria Obsidian Black + Champagne Gold + Tinted Glass)
    const bodyPaint = new THREE.MeshPhysicalMaterial({
      color: 0x101012,
      metalness: 0.85,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });

    const goldTrim = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.92,
      roughness: 0.2,
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x060910,
      metalness: 0.9,
      roughness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.92,
    });

    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e7,
      emissive: 0xffe08a,
      emissiveIntensity: 2.5,
      roughness: 0.1,
    });

    const taillightMat = new THREE.MeshStandardMaterial({
      color: 0xff1e2d,
      emissive: 0xff1e2d,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });

    const tireMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.78, metalness: 0.1 });
    const discMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.85, roughness: 0.3 });

    // Car Root Group
    const carGroup = new THREE.Group();
    scene.add(carGroup);

    // 1. Sculpted Lower Body (ExtrudeGeometry along Z width)
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-2.15, 0.12); // Front splitter tip
    bodyShape.lineTo(-2.18, 0.28);
    bodyShape.quadraticCurveTo(-1.85, 0.48, -1.15, 0.56); // Sculpted front hood
    bodyShape.lineTo(-0.45, 0.62);
    bodyShape.lineTo(1.25, 0.66); // Rear shoulder
    bodyShape.quadraticCurveTo(1.95, 0.62, 2.12, 0.46); // Rear deck
    bodyShape.lineTo(2.15, 0.20);
    bodyShape.lineTo(1.95, 0.12); // Rear diffuser
    bodyShape.lineTo(-2.15, 0.12);

    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.1,
      bevelSegments: 5,
    });
    bodyGeo.translate(0, 0, -0.78);
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyPaint);
    carGroup.add(bodyMesh);

    // 2. Aerodynamic Fastback Cabin & Glasshouse
    const cabinShape = new THREE.Shape();
    cabinShape.moveTo(-1.05, 0.54);
    cabinShape.quadraticCurveTo(-0.55, 0.96, 0.05, 0.98); // Windshield & roof peak
    cabinShape.quadraticCurveTo(0.85, 0.94, 1.48, 0.62); // Fastback slope
    cabinShape.lineTo(-1.05, 0.54);

    const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
      depth: 1.18,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.08,
      bevelSegments: 4,
    });
    cabinGeo.translate(0, 0, -0.59);
    const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
    carGroup.add(cabinMesh);

    // Roof Spine Accent (Obsidian + Gold pinstripe)
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 1.12), bodyPaint);
    roofCap.position.set(0.1, 0.98, 0);
    carGroup.add(roofCap);

    // 3. Champagne Gold Side Skirts & Front Splitter Accent
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 1.76), goldTrim);
    splitter.position.set(-2.12, 0.11, 0);
    carGroup.add(splitter);

    [-0.90, 0.90].forEach((zPos) => {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.045, 0.05), goldTrim);
      skirt.position.set(0, 0.13, zPos);
      carGroup.add(skirt);
    });

    // 4. Active Rear Spoiler Wing
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 1.68), bodyPaint);
    wing.position.set(2.02, 0.72, 0);
    wing.rotation.z = -0.1;
    carGroup.add(wing);

    [-0.45, 0.45].forEach((zPos) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.04), goldTrim);
      strut.position.set(1.98, 0.62, zPos);
      carGroup.add(strut);
    });

    // 5. Glowing LED Headlights & Taillight Bar
    [-0.62, 0.62].forEach((zPos) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.24), headlightMat);
      hl.position.set(-2.06, 0.36, zPos);
      hl.rotation.z = -0.22;
      carGroup.add(hl);
    });

    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.48), taillightMat);
    tailBar.position.set(2.21, 0.44, 0);
    carGroup.add(tailBar);

    // 6. 4 Detailed 3D Alloy Wheels with Gold Calipers
    const wheels = [];
    const wheelPositions = [
      [-1.32, 0.24, 0.88],
      [-1.32, 0.24, -0.88],
      [1.34, 0.24, 0.88],
      [1.34, 0.24, -0.88],
    ];

    wheelPositions.forEach(([wx, wy, wz]) => {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(wx, wy, wz);

      // Tire
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 32), tireMat);
      tire.rotation.x = Math.PI / 2;
      wheelGroup.add(tire);

      // Brake disc
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.27, 24), discMat);
      disc.rotation.x = Math.PI / 2;
      wheelGroup.add(disc);

      // Gold outer rim ring
      const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 12, 32), goldTrim);
      rimRing.position.z = wz > 0 ? 0.13 : -0.13;
      wheelGroup.add(rimRing);

      // 5 Spokes
      for (let s = 0; s < 5; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.44, 0.03), goldTrim);
        spoke.rotation.z = (s / 5) * Math.PI;
        spoke.position.z = wz > 0 ? 0.125 : -0.125;
        wheelGroup.add(spoke);
      }

      // Gold brake caliper
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.08), goldTrim);
      caliper.position.set(0.14, 0.06, wz > 0 ? 0.09 : -0.09);
      carGroup.add(wheelGroup);
      wheels.push(wheelGroup);
      wheelGroup.add(caliper);
    });

    // 7. Showroom Turntable Rings beneath the car
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.45, 2.52, 64),
      new THREE.MeshBasicMaterial({ color: 0xc9a75d, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = -0.13;
    scene.add(innerRing);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.78, 2.81, 64),
      new THREE.MeshBasicMaterial({ color: 0x0f0f0f, side: THREE.DoubleSide, transparent: true, opacity: 0.15 })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = -0.13;
    scene.add(outerRing);

    // Soft contact shadow disc
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.35, 48),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.08 })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = -0.14;
    scene.add(shadowDisc);

    // Animation loop
    let animId;
    let currentYaw = 0.65;
    let currentPitch = 0.18;

    const animate = () => {
      const p = pointerRef.current;
      if (!p.dragging) {
        p.targetYaw += 0.005;
      }
      currentYaw += (p.targetYaw - currentYaw) * 0.07;
      currentPitch += (p.targetPitch - currentPitch) * 0.07;

      carGroup.rotation.y = currentYaw;
      carGroup.rotation.x = currentPitch * 0.35;
      carGroup.position.y = Math.sin(Date.now() * 0.0018) * 0.025;

      wheels.forEach((w) => {
        w.rotation.z += 0.03;
      });

      renderer.render(scene, camera);
      animId = requestAnimationFrame(animate);
    };
    animId = requestAnimationFrame(animate);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handlePointerMove = (e) => {
    const p = pointerRef.current;
    if (p.dragging) {
      const dx = e.clientX - p.lastX;
      const dy = e.clientY - p.lastY;
      p.targetYaw += dx * 0.01;
      p.targetPitch = Math.max(-0.2, Math.min(0.45, p.targetPitch + dy * 0.005));
      p.lastX = e.clientX;
      p.lastY = e.clientY;
    }
  };

  return (
    <div
      className="relative w-full h-full flex items-center justify-center select-none cursor-grab active:cursor-grabbing"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        pointerRef.current.dragging = false;
      }}
      onPointerDown={(e) => {
        pointerRef.current.dragging = true;
        pointerRef.current.lastX = e.clientX;
        pointerRef.current.lastY = e.clientY;
      }}
      onPointerUp={() => {
        pointerRef.current.dragging = false;
      }}
      onPointerMove={handlePointerMove}
    >
      {/* Ambient Gold Glow */}
      <div className="absolute w-[420px] h-[420px] rounded-full bg-[#D4AF37]/12 blur-[110px] pointer-events-none" />

      {/* Three.js WebGL Mount */}
      <div ref={mountRef} className="relative z-10 w-full h-full" />

      {/* Floating Spec Callouts */}
      <motion.div
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        className="hidden md:flex absolute top-[20%] right-[10%] z-20 bg-white/95 backdrop-blur-md border border-[#ECECEC] px-4 py-2.5 rounded-xl shadow-[0_12px_30px_rgba(0,0,0,0.06)] items-center gap-3 pointer-events-none"
      >
        <span className="w-2 h-2 rounded-full bg-[#C9A75D] animate-pulse" />
        <div>
          <p className="text-[9px] uppercase tracking-[0.2em] text-[#888888] font-bold">Interactive 3D</p>
          <p className="text-[12px] font-bold text-[#0F0F0F]">
            {isHovered ? 'Drag to Orbit 360°' : 'Luxoria Flagship GT'}
          </p>
        </div>
      </motion.div>

      <motion.div
        animate={{ y: [0, 8, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
        className="hidden md:flex absolute bottom-[20%] right-[12%] z-20 bg-[#0F0F0F] text-white px-4 py-2.5 rounded-xl shadow-xl items-center gap-3 pointer-events-none border border-[#C9A75D]/35"
      >
        <div>
          <p className="text-[9px] uppercase tracking-[0.2em] text-[#C9A75D] font-bold">Curated Fleet</p>
          <p className="text-[12px] font-semibold">V12 · White-Glove Delivery</p>
        </div>
      </motion.div>
    </div>
  );
}
