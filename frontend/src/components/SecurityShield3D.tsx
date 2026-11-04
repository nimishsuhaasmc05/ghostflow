import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export function SecurityShield3D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let width = container.clientWidth || 440;
    let height = container.clientHeight || 340;
    const isReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050811, 0.0038);

    const camera = new THREE.PerspectiveCamera(42, width / Math.max(height, 1), 1, 1000);
    camera.position.set(0, 10, 85);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lights
    const ambientLight = new THREE.AmbientLight(0x1e293b, 1.8);
    scene.add(ambientLight);

    const limeLight = new THREE.PointLight(0x22c55e, 3, 200);
    limeLight.position.set(0, 20, 45);
    scene.add(limeLight);

    const cyanLight = new THREE.PointLight(0x00f0ff, 2.5, 180);
    cyanLight.position.set(-30, -15, 30);
    scene.add(cyanLight);

    // Inner Security Core (Icosahedron)
    const coreGeo = new THREE.IcosahedronGeometry(11, 1);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.35,
      roughness: 0.2,
      metalness: 0.8,
      wireframe: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    // Outer Solid Crystal
    const crystalGeo = new THREE.OctahedronGeometry(7, 0);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.5,
      roughness: 0.1,
      metalness: 0.9,
    });
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
    scene.add(crystalMesh);

    // Cryptographic Orbit Rings (Nested dual rings)
    const ring1Geo = new THREE.TorusGeometry(22, 0.45, 16, 64);
    const ring1Mat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.7 });
    const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
    scene.add(ring1);

    const ring2Geo = new THREE.TorusGeometry(26, 0.35, 16, 64);
    const ring2Mat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.5 });
    const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2.rotation.x = Math.PI / 3;
    scene.add(ring2);

    // Ambient Shield Halo
    const haloGeo = new THREE.SphereGeometry(18, 16, 16);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      wireframe: true,
      transparent: true,
      opacity: 0.12,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    scene.add(halo);

    let animId: number;
    let startTime = performance.now();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) / 1000;

      if (!isReduced) {
        coreMesh.rotation.y = elapsed * 0.35;
        coreMesh.rotation.x = elapsed * 0.2;
        crystalMesh.rotation.y = -elapsed * 0.5;
        crystalMesh.rotation.z = elapsed * 0.3;

        ring1.rotation.x = Math.sin(elapsed * 0.4) * 0.6;
        ring1.rotation.y = elapsed * 0.5;

        ring2.rotation.z = -elapsed * 0.4;
        ring2.rotation.y = Math.cos(elapsed * 0.3) * 0.5;

        const pulse = 1 + Math.sin(elapsed * 2.5) * 0.05;
        halo.scale.set(pulse, pulse, pulse);
      }

      renderer.render(scene, camera);
    };

    animate();

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = entry.contentRect.width || 440;
        height = entry.contentRect.height || 340;
        camera.aspect = width / Math.max(height, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.dispose();
      scene.clear();
      if (container) container.innerHTML = '';
    };
  }, []);

  if (webglError) {
    return (
      <div className="section-3d-fallback" aria-label="3D Security Visual">
        <div className="fallback-glow-node shield" />
      </div>
    );
  }

  return (
    <div className="security-3d-wrap" aria-hidden="true">
      <div className="security-3d-canvas" ref={containerRef} />
      <div className="security-3d-badge">
        <span className="live-dot green" /> ZERO EXFILTRATION • AIR-GAPPED ISOLATION
      </div>
    </div>
  );
}

