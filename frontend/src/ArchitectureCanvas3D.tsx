import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  RotateCcw,
  Sparkles,
  Play,
  Pause,
  AlertTriangle,
  Layers,
  Box,
} from 'lucide-react';
import type { DependencyGraph, Finding, GraphNode } from './types';

interface Props {
  graph: DependencyGraph;
  selectedNodeId: string | null;
  onSelectNode: (node: GraphNode) => void;
  findings?: Finding[];
  isReducedMotion?: boolean;
  onSwitchTo2D?: () => void;
}

export function ArchitectureCanvas3D({
  graph,
  selectedNodeId,
  onSelectNode,
  findings = [],
  isReducedMotion = false,
  onSwitchTo2D,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [autoRotate, setAutoRotate] = useState(!isReducedMotion);
  const [nodeCount, setNodeCount] = useState(0);
  const [webglError, setWebglError] = useState<string | null>(null);

  // References to keep animation loop & raycasting in sync
  const stateRef = useRef({
    scene: null as THREE.Scene | null,
    camera: null as THREE.PerspectiveCamera | null,
    renderer: null as THREE.WebGLRenderer | null,
    nodeMeshes: [] as { mesh: THREE.Mesh; node: GraphNode; baseColor: THREE.Color }[],
    edgeLines: [] as THREE.Line[],
    particlePoints: null as THREE.Points | null,
    autoRotate: !isReducedMotion,
    isInteracting: false,
    selectedNodeId,
    onSelectNode,
  });

  stateRef.current.autoRotate = autoRotate;
  stateRef.current.selectedNodeId = selectedNodeId;
  stateRef.current.onSelectNode = onSelectNode;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    // Reset error state on fresh mount
    setWebglError(null);

    // 1. Scene & Camera
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06080a); // Deep obsidian
    scene.fog = new THREE.FogExp2(0x06080a, 0.0035);

    const camera = new THREE.PerspectiveCamera(45, width / Math.max(height, 1), 1, 1000);
    camera.position.set(0, 40, 180);

    // 2. Renderer with WebGL error protection
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'WebGL not supported';
      setWebglError(msg);
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 3. Lighting
    const ambientLight = new THREE.AmbientLight(0x223344, 1.2);
    scene.add(ambientLight);

    const cyanLight = new THREE.PointLight(0x00f0ff, 2.5, 300);
    cyanLight.position.set(-80, 50, 60);
    scene.add(cyanLight);

    const limeLight = new THREE.PointLight(0xccff00, 2.0, 300);
    limeLight.position.set(80, -40, 60);
    scene.add(limeLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(0, 100, 50);
    scene.add(dirLight);

    // 4. Grid floor
    const gridHelper = new THREE.GridHelper(260, 26, 0x00f0ff, 0x121a24);
    gridHelper.position.y = -60;
    scene.add(gridHelper);

    // 5. Position nodes in 3D space based on role/type
    const nodePositionMap = new Map<string, THREE.Vector3>();
    const nodeMeshes: { mesh: THREE.Mesh; node: GraphNode; baseColor: THREE.Color }[] = [];

    const nodes = graph?.nodes || [];
    setNodeCount(nodes.length);

    // Grouping by type
    const feCalls = nodes.filter((n) => n.type === 'frontend_call');
    const beRoutes = nodes.filter((n) => n.type === 'backend_route');
    const schemas = nodes.filter((n) => n.type === 'schema_model');
    const findingNodes = nodes.filter((n) => n.type === 'finding');
    const rootCauses = nodes.filter((n) => n.type === 'root_cause');
    const componentFiles = nodes.filter((n) => n.type === 'component_file');

    rootCauses.forEach((n, idx) => {
      const pos = new THREE.Vector3(
        (idx - rootCauses.length / 2) * 35,
        60,
        20
      );
      nodePositionMap.set(n.id, pos);
    });

    componentFiles.forEach((n, idx) => {
      const pos = new THREE.Vector3(
        (idx - componentFiles.length / 2) * 25,
        -45,
        (idx % 2 === 0 ? 15 : -15)
      );
      nodePositionMap.set(n.id, pos);
    });

    // Layout rings / layers
    feCalls.forEach((n, idx) => {
      const angle = (idx / Math.max(feCalls.length, 1)) * Math.PI * 1.5 - Math.PI * 0.75;
      const radius = 55 + (idx % 2) * 15;
      const pos = new THREE.Vector3(
        -55 + Math.cos(angle) * 20,
        Math.sin(angle) * radius * 0.6,
        (idx % 3 - 1) * 20
      );
      nodePositionMap.set(n.id, pos);
    });

    beRoutes.forEach((n, idx) => {
      const angle = (idx / Math.max(beRoutes.length, 1)) * Math.PI * 1.5 - Math.PI * 0.75;
      const radius = 55 + (idx % 2) * 15;
      const pos = new THREE.Vector3(
        55 + Math.cos(angle) * 20,
        Math.sin(angle) * radius * 0.6,
        (idx % 3 - 1) * 20
      );
      nodePositionMap.set(n.id, pos);
    });

    schemas.forEach((n, idx) => {
      const pos = new THREE.Vector3(
        0,
        (idx - schemas.length / 2) * 18,
        (idx % 2 === 0 ? 25 : -25)
      );
      nodePositionMap.set(n.id, pos);
    });

    findingNodes.forEach((n, idx) => {
      // Position finding nodes slightly offset in front
      const pos = new THREE.Vector3(
        (idx % 2 === 0 ? -25 : 25),
        25 + (idx % 4) * 12,
        35
      );
      nodePositionMap.set(n.id, pos);
    });

    // Create 3D Meshes for nodes
    nodes.forEach((node) => {
      const pos = nodePositionMap.get(node.id) || new THREE.Vector3(0, 0, 0);
      let geom: THREE.BufferGeometry;
      let colorHex: number;

      if (node.type === 'frontend_call') {
        geom = new THREE.CylinderGeometry(4.5, 4.5, 3.5, 6);
        colorHex = 0x00f0ff; // Electric cyan
      } else if (node.type === 'backend_route') {
        geom = new THREE.BoxGeometry(7, 7, 7);
        colorHex = 0x10b981; // Emerald green
      } else if (node.type === 'schema_model') {
        geom = new THREE.OctahedronGeometry(5);
        colorHex = 0x8b5cf6; // Violet
      } else if (node.type === 'root_cause') {
        geom = new THREE.DodecahedronGeometry(6.5);
        colorHex = 0xf43f5e; // Radiant rose
      } else if (node.type === 'component_file') {
        geom = new THREE.BoxGeometry(5.5, 5.5, 5.5);
        colorHex = 0xf59e0b; // Warm amber
      } else {
        // Finding node
        geom = new THREE.IcosahedronGeometry(4.5);
        colorHex = 0xccff00; // Acid lime
      }

      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.8,
      });

      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.copy(pos);
      mesh.userData = { nodeId: node.id, node };
      scene.add(mesh);

      nodeMeshes.push({
        mesh,
        node,
        baseColor: new THREE.Color(colorHex),
      });
    });

    // 6. Create 3D Connecting Edges
    const edges = graph?.edges || [];
    const edgeLines: THREE.Line[] = [];
    const particlePositions: number[] = [];

    edges.forEach((edge) => {
      const startPos = nodePositionMap.get(edge.source);
      const endPos = nodePositionMap.get(edge.target);
      if (!startPos || !endPos) return;

      const midPoint = new THREE.Vector3().addVectors(startPos, endPos).multiplyScalar(0.5);
      midPoint.y += 12; // Arched curve in 3D
      midPoint.z += (Math.random() - 0.5) * 10;

      const curve = new THREE.QuadraticBezierCurve3(startPos, midPoint, endPos);
      const points = curve.getPoints(24);
      const geom = new THREE.BufferGeometry().setFromPoints(points);

      const isMismatch = edge.is_mismatch || edge.type === 'flags_issue';
      const edgeColor = isMismatch ? 0xccff00 : 0x00f0ff; // Acid lime or Cyan

      const mat = new THREE.LineBasicMaterial({
        color: edgeColor,
        transparent: true,
        opacity: isMismatch ? 0.85 : 0.45,
        linewidth: isMismatch ? 2 : 1,
      });

      const line = new THREE.Line(geom, mat);
      scene.add(line);
      edgeLines.push(line);

      // Add particles along curve
      for (let i = 0; i < points.length; i += 4) {
        particlePositions.push(points[i].x, points[i].y, points[i].z);
      }
    });

    // Particles system
    let particleSystem: THREE.Points | null = null;
    if (particlePositions.length > 0) {
      const pGeom = new THREE.BufferGeometry();
      pGeom.setAttribute('position', new THREE.Float32BufferAttribute(particlePositions, 3));
      const pMat = new THREE.PointsMaterial({
        color: 0x00f0ff,
        size: 2.5,
        transparent: true,
        opacity: 0.75,
      });
      particleSystem = new THREE.Points(pGeom, pMat);
      scene.add(particleSystem);
    }

    stateRef.current.scene = scene;
    stateRef.current.camera = camera;
    stateRef.current.renderer = renderer;
    stateRef.current.nodeMeshes = nodeMeshes;
    stateRef.current.edgeLines = edgeLines;
    stateRef.current.particlePoints = particleSystem;

    // 7. Raycaster & Interaction Handling
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handleMouseMove = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(nodeMeshes.map((m) => m.mesh));

      if (intersects.length > 0) {
        const hit = intersects[0].object as THREE.Mesh;
        const targetNode = hit.userData.node as GraphNode;
        setHoveredNode(targetNode);
        setHoverPos({ x: event.clientX - rect.left, y: event.clientY - rect.top });
        container.style.cursor = 'pointer';
      } else {
        setHoveredNode(null);
        setHoverPos(null);
        container.style.cursor = 'grab';
      }
    };

    const handleClick = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(nodeMeshes.map((m) => m.mesh));

      if (intersects.length > 0) {
        const hit = intersects[0].object as THREE.Mesh;
        const targetNode = hit.userData.node as GraphNode;
        stateRef.current.onSelectNode(targetNode);
      }
    };

    // Orbit Controls logic
    let isDragging = false;
    let previousMouseX = 0;
    let previousMouseY = 0;
    let sphericalTheta = 0;
    let sphericalPhi = Math.PI / 3;
    let cameraRadius = 180;

    const updateCameraPos = () => {
      camera.position.x = cameraRadius * Math.sin(sphericalPhi) * Math.sin(sphericalTheta);
      camera.position.y = cameraRadius * Math.cos(sphericalPhi);
      camera.position.z = cameraRadius * Math.sin(sphericalPhi) * Math.cos(sphericalTheta);
      camera.lookAt(0, 0, 0);
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button === 0) {
        isDragging = true;
        previousMouseX = e.clientX;
        previousMouseY = e.clientY;
        container.style.cursor = 'grabbing';
      }
    };

    const handleMouseUp = () => {
      isDragging = false;
      container.style.cursor = 'grab';
    };

    const handleMouseDrag = (e: MouseEvent) => {
      if (!isDragging) return;
      const deltaX = e.clientX - previousMouseX;
      const deltaY = e.clientY - previousMouseY;
      previousMouseX = e.clientX;
      previousMouseY = e.clientY;

      sphericalTheta -= deltaX * 0.007;
      sphericalPhi = Math.max(0.1, Math.min(Math.PI - 0.1, sphericalPhi - deltaY * 0.007));
      updateCameraPos();
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraRadius = Math.max(60, Math.min(320, cameraRadius + e.deltaY * 0.12));
      updateCameraPos();
    };

    renderer.domElement.addEventListener('mousemove', handleMouseMove);
    renderer.domElement.addEventListener('click', handleClick);
    renderer.domElement.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('mousemove', handleMouseDrag);
    renderer.domElement.addEventListener('wheel', handleWheel, { passive: false });

    // 8. Animation Loop
    let animId: number;
    let clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsedTime = clock.getElapsedTime();

      // Slow orbital drift
      if (stateRef.current.autoRotate && !isDragging) {
        sphericalTheta += 0.002;
        updateCameraPos();
      }

      // Gentle pulsing on finding meshes and selected meshes
      nodeMeshes.forEach(({ mesh, node, baseColor }) => {
        const isSelected = node.id === stateRef.current.selectedNodeId;
        const isFinding = node.type === 'finding';
        const mat = mesh.material as THREE.MeshStandardMaterial;

        if (isSelected) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = 0.8 + Math.sin(elapsedTime * 6) * 0.2;
          mesh.scale.setScalar(1.25);
        } else if (isFinding) {
          mat.emissive.copy(baseColor);
          mat.emissiveIntensity = 0.4 + Math.sin(elapsedTime * 4) * 0.3;
          mesh.scale.setScalar(1.0 + Math.sin(elapsedTime * 3) * 0.08);
        } else {
          mat.emissive.copy(baseColor);
          mat.emissiveIntensity = 0.35;
          mesh.scale.setScalar(1.0);
        }
      });

      renderer.render(scene, camera);
    };

    animate();

    // 9. Resize Handling with ResizeObserver
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 500;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width: w, height: h } = entry.contentRect;
          if (w > 0 && h > 0) {
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h, false);
          }
        }
      });
      resizeObserver.observe(container);
    }

    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('mousemove', handleMouseMove);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('mousemove', handleMouseDrag);
      renderer.domElement.removeEventListener('wheel', handleWheel);
      renderer.dispose();
      if (container && renderer.domElement) {
        container.innerHTML = '';
      }
    };
  }, [graph, isReducedMotion]);

  const resetView = () => {
    const camera = stateRef.current.camera;
    if (camera) {
      camera.position.set(0, 40, 180);
      camera.lookAt(0, 0, 0);
    }
  };

  if (webglError) {
    return (
      <div
        className="canvas-3d-wrapper canvas-3d-fallback"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          minHeight: 480,
          background: '#06080a',
          color: '#94a3b8',
          padding: 32,
          textAlign: 'center',
          position: 'relative',
        }}
      >
        <div
          style={{
            background: 'rgba(255, 107, 74, 0.1)',
            border: '1px solid rgba(255, 107, 74, 0.3)',
            borderRadius: '50%',
            padding: 16,
            marginBottom: 16,
          }}
        >
          <AlertTriangle size={36} color="#ff6b4a" />
        </div>
        <h3 style={{ color: '#f1f5f9', margin: '0 0 8px 0', fontSize: 16, fontWeight: 600 }}>
          3D Architecture Space – WebGL Context Unavailable
        </h3>
        <p style={{ maxWidth: 460, fontSize: 13, color: '#94a3b8', lineHeight: 1.6, margin: '0 0 20px 0' }}>
          GhostFlow requires hardware-accelerated WebGL to render real-time 3D node orbits and spatial dependencies.
          WebGL could not be initialized in this environment ({webglError}).
        </p>
        <div style={{ display: 'flex', gap: 12 }}>
          {onSwitchTo2D && (
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="btn-toolbar"
              style={{
                background: 'rgba(0, 240, 255, 0.15)',
                borderColor: '#00f0ff',
                color: '#00f0ff',
                cursor: 'pointer',
                pointerEvents: 'auto',
                padding: '8px 16px',
                borderRadius: 8,
              }}
            >
              <Layers size={14} style={{ marginRight: 6 }} /> Switch to 2D Flow Graph
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!graph?.nodes || graph.nodes.length === 0) {
    return (
      <div
        className="canvas-3d-wrapper"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          minHeight: 480,
          background: '#06080a',
          color: '#64748b',
          textAlign: 'center',
          position: 'relative',
        }}
      >
        <Box size={40} style={{ opacity: 0.4, marginBottom: 12 }} />
        <div style={{ color: '#94a3b8', fontWeight: 600, fontSize: 14 }}>No Nodes in Architecture Graph</div>
        <p style={{ fontSize: 12, marginTop: 4, maxWidth: 360 }}>
          The active scan did not produce any API calls, routes, or contract models to display.
        </p>
      </div>
    );
  }

  return (
    <div className="canvas-3d-wrapper" style={{ position: 'relative', width: '100%', height: '100%', minHeight: 480 }}>
      {/* 3D WebGL Canvas Mount */}
      <div ref={mountRef} style={{ width: '100%', height: '100%', outline: 'none' }} />

      {/* Floating HUD Tooltip */}
      {hoveredNode && hoverPos && (
        <div
          className="canvas-3d-hud"
          style={{
            position: 'absolute',
            left: Math.min(hoverPos.x + 16, (mountRef.current?.clientWidth || 800) - 260),
            top: Math.max(hoverPos.y - 40, 16),
            pointerEvents: 'none',
            zIndex: 10,
          }}
        >
          <div className="hud-badge-row">
            <span className={`hud-badge ${hoveredNode.type}`}>
              {hoveredNode.type.replace('_', ' ').toUpperCase()}
            </span>
            <span className="hud-role">{hoveredNode.role}</span>
          </div>
          <div className="hud-label">{hoveredNode.label}</div>
          {hoveredNode.sublabel && <div className="hud-sub">{hoveredNode.sublabel}</div>}
          {hoveredNode.file && (
            <div className="hud-meta">
              <code>{hoveredNode.file}:{hoveredNode.line || 1}</code>
            </div>
          )}
          <div className="hud-hint">Click to inspect connected findings</div>
        </div>
      )}

      {/* 3D Scene Controls Toolbar */}
      <div className="canvas-3d-toolbar">
        <div className="canvas-3d-title">
          <Sparkles size={14} className="accent-cyan-icon" />
          <span><b>3D Architecture Space</b> ({nodeCount} nodes{findings.length > 0 ? `, ${findings.length} findings` : ''})</span>
        </div>
        <div className="canvas-3d-actions">
          <button
            className={`btn-toolbar ${autoRotate ? 'active' : ''}`}
            onClick={() => setAutoRotate(!autoRotate)}
            title={autoRotate ? 'Pause Orbit' : 'Start Orbit'}
          >
            {autoRotate ? <Pause size={13} /> : <Play size={13} />}
            <span>{autoRotate ? 'Rotating' : 'Static'}</span>
          </button>
          <button className="btn-toolbar" onClick={resetView} title="Reset Camera">
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="canvas-3d-legend">
        <div className="legend-item"><span className="legend-dot fe" /> Frontend Calls</div>
        <div className="legend-item"><span className="legend-dot be" /> Backend Routes</div>
        <div className="legend-item"><span className="legend-dot schema" /> Schema Models</div>
        <div className="legend-item"><span className="legend-dot defect" /> Findings / Issues</div>
      </div>
    </div>
  );
}
