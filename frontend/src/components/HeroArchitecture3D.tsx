import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface NodeData {
  id: string;
  label: string;
  category: 'frontend' | 'gateway' | 'backend' | 'database' | 'anomaly';
  pos: [number, number, number];
  color: number;
  size: number;
  status: string;
}

const NODES: NodeData[] = [
  { id: 'fe-app', label: 'React Client', category: 'frontend', pos: [-48, 12, 10], color: 0x38bdf8, size: 5.6, status: 'Active • v0.4.0' },
  { id: 'fe-auth', label: 'Auth Provider', category: 'frontend', pos: [-40, -18, 18], color: 0x00f0ff, size: 4.6, status: 'Token Auth' },
  { id: 'api-gw', label: 'API Gateway', category: 'gateway', pos: [-6, 6, 0], color: 0x00f0ff, size: 6.8, status: 'FastAPI Router' },
  { id: 'be-orders', label: 'Orders Service', category: 'backend', pos: [26, 26, -12], color: 0x22c55e, size: 5.2, status: 'POST /checkout' },
  { id: 'be-users', label: 'User Service', category: 'backend', pos: [22, -14, 14], color: 0x22c55e, size: 4.8, status: 'GET /profile' },
  { id: 'db-postgres', label: 'PostgreSQL DB', category: 'database', pos: [58, 16, -8], color: 0x8b5cf6, size: 5.8, status: 'Relational Store' },
  { id: 'db-sqlite', label: 'Local SQLite', category: 'database', pos: [50, -20, 8], color: 0xa855f7, size: 5.0, status: 'Scan History DB' },
  { id: 'root-cause', label: 'Contract Drift', category: 'anomaly', pos: [8, 46, -4], color: 0xf43f5e, size: 6.0, status: 'API001 Detected' },
];

const EDGES: [string, string, number][] = [
  ['fe-app', 'api-gw', 0x38bdf8],
  ['fe-auth', 'api-gw', 0x00f0ff],
  ['api-gw', 'be-orders', 0x00f0ff],
  ['api-gw', 'be-users', 0x22c55e],
  ['be-orders', 'db-postgres', 0x8b5cf6],
  ['be-users', 'db-postgres', 0x8b5cf6],
  ['be-orders', 'db-sqlite', 0xa855f7],
  ['be-orders', 'root-cause', 0xf43f5e],
];

interface NodeMeshEntry {
  mesh: THREE.Mesh;
  data: NodeData;
  halo: THREE.Mesh;
  sprite?: THREE.Sprite;
  basePos: THREE.Vector3;
  phase: number;
}

function createLabelSprite(text: string, colorHex: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 300, 72);
    // Dark pill container with glowing border
    ctx.fillStyle = 'rgba(8, 12, 22, 0.82)';
    ctx.beginPath();
    ctx.roundRect(8, 8, 284, 56, 14);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = `#${colorHex.toString(16).padStart(6, '0')}`;
    ctx.stroke();

    // High contrast title text
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 150, 36);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(20, 4.8, 1);
  return sprite;
}

export function HeroArchitecture3D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoveredNode, setHoveredNode] = useState<NodeData | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let width = container.clientWidth || 640;
    let height = container.clientHeight || 480;

    // Detect prefers-reduced-motion
    const isReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 1. Scene
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050811, 0.0032);

    // 2. Camera
    const camera = new THREE.PerspectiveCamera(44, width / Math.max(height, 1), 1, 1000);
    camera.position.set(0, 10, 138);

    // 3. Renderer
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4. Lights
    const ambientLight = new THREE.AmbientLight(0x1e293b, 2.0);
    scene.add(ambientLight);

    const cyanLight = new THREE.PointLight(0x00f0ff, 3.5, 320);
    cyanLight.position.set(-60, 45, 80);
    scene.add(cyanLight);

    const violetLight = new THREE.PointLight(0x818cf8, 2.8, 300);
    violetLight.position.set(65, -35, 60);
    scene.add(violetLight);

    const redLight = new THREE.PointLight(0xf43f5e, 2.4, 180);
    redLight.position.set(8, 50, 15);
    scene.add(redLight);

    // 5. Grid plane for spatial depth
    const gridHelper = new THREE.GridHelper(260, 26, 0x1e293b, 0x0f172a);
    gridHelper.position.y = -44;
    (gridHelper.material as THREE.Material).opacity = 0.22;
    (gridHelper.material as THREE.Material).transparent = true;
    scene.add(gridHelper);

    // 6. Nodes & Meshes
    const nodeMap = new Map<string, THREE.Vector3>();
    const nodeMeshes: NodeMeshEntry[] = [];

    NODES.forEach((node, index) => {
      const pos = new THREE.Vector3(...node.pos);
      nodeMap.set(node.id, pos);

      let geo: THREE.BufferGeometry;
      if (node.category === 'frontend') {
        geo = new THREE.IcosahedronGeometry(node.size, 1);
      } else if (node.category === 'gateway') {
        geo = new THREE.OctahedronGeometry(node.size, 0);
      } else if (node.category === 'database') {
        geo = new THREE.CylinderGeometry(node.size * 0.9, node.size * 0.9, node.size * 1.5, 16);
      } else if (node.category === 'anomaly') {
        geo = new THREE.DodecahedronGeometry(node.size, 0);
      } else {
        geo = new THREE.BoxGeometry(node.size * 1.35, node.size * 1.35, node.size * 1.35);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: node.color,
        emissive: node.color,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.75,
        wireframe: node.category === 'anomaly',
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      scene.add(mesh);

      // Outer glowing halo ring
      const haloGeo = new THREE.RingGeometry(node.size * 1.35, node.size * 1.7, 32);
      const haloMat = new THREE.MeshBasicMaterial({
        color: node.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.4,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.copy(pos);
      halo.rotation.x = Math.PI / 2;
      scene.add(halo);

      // Floating text label sprite
      const sprite = createLabelSprite(node.label, node.color);
      sprite.position.set(pos.x, pos.y + node.size + 4.5, pos.z);
      scene.add(sprite);

      nodeMeshes.push({
        mesh,
        data: node,
        halo,
        sprite,
        basePos: pos.clone(),
        phase: index * 0.8,
      });
    });

    // 7. Edges with pulsing energy packets
    const edgeData: {
      line: THREE.Line;
      id1: string;
      id2: string;
    }[] = [];
    const pulsePackets: {
      mesh: THREE.Mesh;
      p1: THREE.Vector3;
      p2: THREE.Vector3;
      t: number;
      speed: number;
    }[] = [];

    EDGES.forEach(([id1, id2, color]) => {
      const p1 = nodeMap.get(id1);
      const p2 = nodeMap.get(id2);
      if (!p1 || !p2) return;

      const points = [p1.clone(), p2.clone()];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
      const lineMat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: color === 0xf43f5e ? 0.85 : 0.45,
        linewidth: 2,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      scene.add(line);
      edgeData.push({ line, id1, id2 });

      // Energy packet that travels along the edge
      const packetGeo = new THREE.SphereGeometry(1.2, 8, 8);
      const packetMat = new THREE.MeshBasicMaterial({ color, wireframe: false });
      const packet = new THREE.Mesh(packetGeo, packetMat);
      scene.add(packet);

      pulsePackets.push({
        mesh: packet,
        p1,
        p2,
        t: Math.random(),
        speed: 0.009 + Math.random() * 0.009,
      });
    });

    // 8. Ambient Dust Particles
    const particleCount = 260;
    const particleGeo = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      particlePositions[i * 3] = (Math.random() - 0.5) * 240;
      particlePositions[i * 3 + 1] = (Math.random() - 0.5) * 140;
      particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 180;
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 1.4,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    // 9. Interactive Mouse Parallax
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2(-999, -999);
    let targetParallaxX = 0;
    let targetParallaxY = 0;
    let currentParallaxX = 0;
    let currentParallaxY = 0;

    const onPointerMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      mouse.x = (x / rect.width) * 2 - 1;
      mouse.y = -(y / rect.height) * 2 + 1;

      if (!isReduced) {
        targetParallaxX = mouse.x * 24;
        targetParallaxY = mouse.y * 14;
      }

      // Check raycast intersections
      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(nodeMeshes.map((n) => n.mesh));

      if (intersects.length > 0) {
        const hitMesh = intersects[0].object;
        const hit = nodeMeshes.find((n) => n.mesh === hitMesh);
        if (hit) {
          setHoveredNode(hit.data);
          setTooltipPos({ x: e.clientX, y: e.clientY });
          container.style.cursor = 'pointer';
          return;
        }
      }
      setHoveredNode(null);
      container.style.cursor = 'default';
    };

    window.addEventListener('mousemove', onPointerMove, { passive: true });

    // 10. Robust ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = entry.contentRect.width || 640;
        height = entry.contentRect.height || 480;
        camera.aspect = width / Math.max(height, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      }
    });
    resizeObserver.observe(container);

    // 11. Living Animation Loop
    let animId: number;
    let startTime = performance.now();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) / 1000;

      if (!isReduced) {
        // Smooth parallax
        currentParallaxX += (targetParallaxX - currentParallaxX) * 0.06;
        currentParallaxY += (targetParallaxY - currentParallaxY) * 0.06;

        // Cinematic camera breathing
        camera.position.x = currentParallaxX + Math.sin(elapsed * 0.3) * 5;
        camera.position.y = 10 + currentParallaxY + Math.sin(elapsed * 0.45) * 3;
        camera.position.z = 138 + Math.cos(elapsed * 0.3) * 4;
        camera.lookAt(0, 4, 0);

        // Whole scene gentle continuous rotation
        scene.rotation.y = Math.sin(elapsed * 0.18) * 0.12 + currentParallaxX * 0.003;

        // Floating nodes
        nodeMeshes.forEach(({ mesh, halo, sprite, data, basePos, phase }) => {
          const floatY = Math.sin(elapsed * 1.6 + phase) * 2.4;
          mesh.position.y = basePos.y + floatY;
          halo.position.y = basePos.y + floatY;
          if (sprite) {
            sprite.position.y = basePos.y + floatY + data.size + 4.5;
          }

          mesh.rotation.x += 0.01;
          mesh.rotation.y += 0.015;
          halo.rotation.z += 0.008;

          if (data.category === 'anomaly') {
            const scale = 1 + Math.sin(elapsed * 5.5) * 0.18;
            mesh.scale.set(scale, scale, scale);
            redLight.intensity = 1.8 + Math.sin(elapsed * 5.5) * 0.9;
          }
        });

        // Edge lines dynamically connected to moving nodes
        edgeData.forEach(({ line, id1, id2 }) => {
          const m1 = nodeMeshes.find((n) => n.data.id === id1);
          const m2 = nodeMeshes.find((n) => n.data.id === id2);
          if (m1 && m2) {
            const posAttr = line.geometry.attributes.position as THREE.BufferAttribute;
            posAttr.setXYZ(0, m1.mesh.position.x, m1.mesh.position.y, m1.mesh.position.z);
            posAttr.setXYZ(1, m2.mesh.position.x, m2.mesh.position.y, m2.mesh.position.z);
            posAttr.needsUpdate = true;
          }
        });

        // Move energy packets along edges
        pulsePackets.forEach((pkt) => {
          pkt.t += pkt.speed;
          if (pkt.t > 1) pkt.t = 0;
          pkt.mesh.position.lerpVectors(pkt.p1, pkt.p2, pkt.t);
        });

        // Particle nebula drift
        particles.rotation.y = elapsed * 0.035;
        particles.rotation.x = Math.sin(elapsed * 0.02) * 0.025;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('mousemove', onPointerMove);
      resizeObserver.disconnect();
      renderer.dispose();
      scene.clear();
      if (container) {
        container.innerHTML = '';
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="hero-3d-fallback" aria-label="3D Architecture Graphic">
        <div className="fallback-grid-glow" />
      </div>
    );
  }

  return (
    <div className="hero-3d-wrapper" aria-hidden="true">
      <div className="hero-3d-container" ref={containerRef} />
      {hoveredNode && tooltipPos && (
        <div
          className="node-3d-tooltip"
          style={{
            left: `${tooltipPos.x + 14}px`,
            top: `${tooltipPos.y + 14}px`,
          }}
        >
          <div className="node-tooltip-header">
            <span
              className="node-tooltip-dot"
              style={{
                backgroundColor: `#${hoveredNode.color.toString(16).padStart(6, '0')}`,
              }}
            />
            <span className="node-tooltip-title">{hoveredNode.label}</span>
          </div>
          <span className="node-tooltip-status">{hoveredNode.status}</span>
        </div>
      )}
    </div>
  );
}
