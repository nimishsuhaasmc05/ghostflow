import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';

interface LayerInfo {
  id: string;
  name: string;
  y: number;
  color: number;
  description: string;
  stats: string;
}

const LAYERS: LayerInfo[] = [
  { id: 'client', name: '01. Client AST Layer', y: 36, color: 0x38bdf8, description: 'React AST parsing, fetch / Axios endpoints extraction', stats: '14 files scanned' },
  { id: 'contract', name: '02. API Contract Matrix', y: 18, color: 0x00f0ff, description: 'OpenAPI synchronization, HTTP method & payload matching', stats: '98.5% contract match' },
  { id: 'backend', name: '03. FastAPI Routers', y: 0, color: 0x22c55e, description: 'Router decorators, parameter types, response models', stats: '12 endpoints mapped' },
  { id: 'database', name: '04. Schema & Migrations', y: -18, color: 0x8b5cf6, description: 'SQLAlchemy model definitions vs Alembic migration drift', stats: '8 models verified' },
  { id: 'causal', name: '05. Causal Intelligence', y: -36, color: 0xf43f5e, description: 'Deterministic root-cause graph, symptom clustering', stats: '1 root cause isolated' },
];

export function ArchitectureEngine3D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedLayer, setSelectedLayer] = useState<LayerInfo>(LAYERS[2]);
  const [autoRotate, setAutoRotate] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    layerMeshes: { group: THREE.Group; layer: LayerInfo }[];
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 460;
    const isReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 1. Scene & Camera
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050811, 0.0035);

    const camera = new THREE.PerspectiveCamera(40, width / Math.max(height, 1), 1, 1000);
    camera.position.set(0, 25, 140);

    // 2. Renderer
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

    // 3. Lighting
    const ambientLight = new THREE.AmbientLight(0x223344, 1.8);
    scene.add(ambientLight);

    const topCyanLight = new THREE.PointLight(0x00f0ff, 2.5, 250);
    topCyanLight.position.set(0, 60, 50);
    scene.add(topCyanLight);

    const bottomVioletLight = new THREE.PointLight(0x818cf8, 2.0, 250);
    bottomVioletLight.position.set(0, -60, 50);
    scene.add(bottomVioletLight);

    // 4. Staggered 3D Floating Layers (Active Theory / Lusion architectural tiers)
    const layerMeshes: { group: THREE.Group; layer: LayerInfo }[] = [];

    LAYERS.forEach((layer) => {
      const group = new THREE.Group();
      group.position.y = layer.y;

      // Tier Glass Plate
      const plateGeo = new THREE.BoxGeometry(64, 1.2, 42);
      const plateMat = new THREE.MeshStandardMaterial({
        color: layer.color,
        roughness: 0.15,
        metalness: 0.85,
        transparent: true,
        opacity: 0.38,
      });
      const plate = new THREE.Mesh(plateGeo, plateMat);
      group.add(plate);

      // Plate Edge Neon Frame
      const wireGeo = new THREE.EdgesGeometry(plateGeo);
      const wireMat = new THREE.LineBasicMaterial({
        color: layer.color,
        transparent: true,
        opacity: 0.85,
      });
      const wire = new THREE.LineSegments(wireGeo, wireMat);
      group.add(wire);

      // Sub-nodes on the plate representing components
      for (let i = -2; i <= 2; i++) {
        const subGeo = new THREE.CylinderGeometry(1.6, 1.6, 1.4, 12);
        const subMat = new THREE.MeshStandardMaterial({
          color: layer.color,
          emissive: layer.color,
          emissiveIntensity: 0.45,
        });
        const subMesh = new THREE.Mesh(subGeo, subMat);
        subMesh.position.set(i * 12, 1.5, (Math.abs(i) % 2 === 0 ? 6 : -6));
        group.add(subMesh);
      }

      scene.add(group);
      layerMeshes.push({ group, layer });
    });

    // 5. Vertical Energy Beams connecting layers
    for (let x = -20; x <= 20; x += 20) {
      const beamGeo = new THREE.CylinderGeometry(0.35, 0.35, 80, 8);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.35,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(x, 0, 0);
      scene.add(beam);
    }

    sceneRef.current = { scene, camera, renderer, layerMeshes };

    // 6. Interaction: Mouse dragging to orbit
    let isDragging = false;
    let previousMousePosition = { x: 0, y: 0 };
    let targetRotationY = 0;
    let targetRotationX = 0;

    const onMouseDown = (e: MouseEvent) => {
      isDragging = true;
      previousMousePosition = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const deltaX = e.clientX - previousMousePosition.x;
      const deltaY = e.clientY - previousMousePosition.y;

      targetRotationY += deltaX * 0.008;
      targetRotationX += deltaY * 0.005;
      targetRotationX = Math.max(-0.4, Math.min(0.4, targetRotationX));

      previousMousePosition = { x: e.clientX, y: e.clientY };
    };

    const onMouseUp = () => {
      isDragging = false;
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    // 7. Animation Loop
    let animId: number;
    let clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      if (autoRotate && !isDragging && !isReduced) {
        targetRotationY += 0.004;
      }

      // Smooth rotation
      scene.rotation.y += (targetRotationY - scene.rotation.y) * 0.08;
      scene.rotation.x += (targetRotationX - scene.rotation.x) * 0.08;

      // Gentle floating oscillation
      if (!isReduced) {
        layerMeshes.forEach(({ group }, idx) => {
          group.position.y = LAYERS[idx].y + Math.sin(elapsed * 2 + idx * 0.8) * 1.2;
        });
      }

      renderer.render(scene, camera);
    };

    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(() => {
      onResize();
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      resizeObserver.disconnect();
      renderer.dispose();
      scene.clear();
      if (container) container.innerHTML = '';
    };
  }, [autoRotate]);

  if (webglError) {
    return (
      <div className="engine-3d-wrapper">
        <div className="engine-3d-fallback" style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
          <p>WebGL Hardware Acceleration inactive. Showing architectural layer hierarchy.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="engine-3d-wrapper">
      <div className="engine-3d-canvas-wrap" ref={containerRef} />

      <div className="engine-3d-controls">
        <button
          type="button"
          className="engine-btn"
          onClick={() => setAutoRotate(!autoRotate)}
          title="Toggle Auto-Rotation"
        >
          <RotateCcw size={14} className={autoRotate ? 'spin-icon' : ''} />
          <span>{autoRotate ? 'Rotating' : 'Paused'}</span>
        </button>
        <span className="engine-hint">Drag 3D architecture to inspect all 5 layers</span>
      </div>

      <div className="engine-layer-pills">
        {LAYERS.map((layer) => (
          <button
            key={layer.id}
            type="button"
            className={`layer-pill ${selectedLayer.id === layer.id ? 'active' : ''}`}
            style={{
              borderColor: selectedLayer.id === layer.id ? `#${layer.color.toString(16).padStart(6, '0')}` : undefined,
            }}
            onClick={() => setSelectedLayer(layer)}
          >
            <span
              className="layer-pill-dot"
              style={{ backgroundColor: `#${layer.color.toString(16).padStart(6, '0')}` }}
            />
            <span>{layer.name}</span>
          </button>
        ))}
      </div>

      <div className="engine-layer-card">
        <div className="engine-card-header">
          <span
            className="engine-card-badge"
            style={{
              borderColor: `#${selectedLayer.color.toString(16).padStart(6, '0')}`,
              color: `#${selectedLayer.color.toString(16).padStart(6, '0')}`,
            }}
          >
            {selectedLayer.stats}
          </span>
          <h4>{selectedLayer.name}</h4>
        </div>
        <p>{selectedLayer.description}</p>
      </div>
    </div>
  );
}
