import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export function InspectionNode3D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let width = container.clientWidth || 480;
    let height = container.clientHeight || 340;
    const isReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050811, 0.004);

    const camera = new THREE.PerspectiveCamera(40, width / Math.max(height, 1), 1, 1000);
    camera.position.set(0, 15, 95);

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
    const ambientLight = new THREE.AmbientLight(0x1e293b, 2.0);
    scene.add(ambientLight);

    const light1 = new THREE.PointLight(0x00f0ff, 3, 200);
    light1.position.set(-30, 30, 40);
    scene.add(light1);

    const light2 = new THREE.PointLight(0x38bdf8, 2.5, 200);
    light2.position.set(30, -20, 30);
    scene.add(light2);

    // Core Gateway Node (Central Octahedron)
    const coreGeo = new THREE.OctahedronGeometry(9, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.4,
      roughness: 0.2,
      metalness: 0.8,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    // Orbiting Satellite Nodes
    const satelliteCount = 4;
    const satellites: { mesh: THREE.Mesh; angle: number; radius: number; speed: number; yOffset: number }[] = [];
    const colors = [0x38bdf8, 0x22c55e, 0x8b5cf6, 0xf43f5e];

    for (let i = 0; i < satelliteCount; i++) {
      const geo = i === 3 ? new THREE.DodecahedronGeometry(4.2, 0) : new THREE.IcosahedronGeometry(4.2, 1);
      const mat = new THREE.MeshStandardMaterial({
        color: colors[i],
        emissive: colors[i],
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.7,
        wireframe: i === 3,
      });
      const satMesh = new THREE.Mesh(geo, mat);
      scene.add(satMesh);

      satellites.push({
        mesh: satMesh,
        angle: (i / satelliteCount) * Math.PI * 2,
        radius: 28 + (i % 2) * 6,
        speed: 0.012 * (i % 2 === 0 ? 1 : -0.9),
        yOffset: (i - 1.5) * 6,
      });
    }

    // Dynamic Connection Lines
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.5,
    });
    const lineGeos: THREE.BufferGeometry[] = [];
    satellites.forEach(() => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)]);
      const line = new THREE.Line(geo, lineMat);
      scene.add(line);
      lineGeos.push(geo);
    });

    // Orbit Ring
    const ringGeo = new THREE.RingGeometry(29, 30.5, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2.3;
    scene.add(ringMesh);

    let animId: number;
    let startTime = performance.now();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) / 1000;

      if (!isReduced) {
        coreMesh.rotation.y = elapsed * 0.4;
        coreMesh.rotation.x = elapsed * 0.25;
        ringMesh.rotation.z = elapsed * 0.15;

        satellites.forEach((sat, idx) => {
          sat.angle += sat.speed;
          const x = Math.cos(sat.angle) * sat.radius;
          const z = Math.sin(sat.angle) * sat.radius;
          const y = sat.yOffset + Math.sin(elapsed * 2 + idx) * 2;
          sat.mesh.position.set(x, y, z);
          sat.mesh.rotation.y += 0.02;

          // Update line to core
          const geo = lineGeos[idx];
          const pos = geo.attributes.position as THREE.BufferAttribute;
          pos.setXYZ(0, 0, 0, 0);
          pos.setXYZ(1, x, y, z);
          pos.needsUpdate = true;
        });

        scene.rotation.y = Math.sin(elapsed * 0.2) * 0.15;
      }

      renderer.render(scene, camera);
    };

    animate();

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = entry.contentRect.width || 480;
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
      <div className="section-3d-fallback" aria-label="3D Inspection Visual">
        <div className="fallback-glow-node" />
      </div>
    );
  }

  return (
    <div className="inspection-3d-wrap" aria-hidden="true">
      <div className="inspection-3d-canvas" ref={containerRef} />
      <div className="inspection-3d-badge">
        <span className="live-dot" /> LIVE CONTRACT VERIFICATION ENGINE
      </div>
    </div>
  );
}

