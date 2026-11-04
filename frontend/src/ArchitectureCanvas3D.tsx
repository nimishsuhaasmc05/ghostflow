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
    resetCamera: () => {},
  });

  stateRef.current.autoRotate = isReducedMotion ? false : autoRotate;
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
    scene.background = new THREE.Color(0x050811); // Midnight navy / near-black
    scene.fog = new THREE.FogExp2(0x050811, 0.0035);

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

    // 4. Subtle Architecture Layer Floor Frames (Frontend, Backend, Database)
    // Base floor grid
    const gridHelper = new THREE.GridHelper(260, 26, 0x00f0ff, 0x121a24);
    gridHelper.position.y = -60;
    scene.add(gridHelper);

    // Frontend Layer Plane at Y: 42, Z: 32 (Cyan)
    const feGrid = new THREE.GridHelper(160, 8, 0x00f0ff, 0x092636);
    feGrid.position.set(0, 42, 32);
    (feGrid.material as THREE.Material).transparent = true;
    (feGrid.material as THREE.Material).opacity = 0.25;
    scene.add(feGrid);

    // Backend Services Layer Plane at Y: 6, Z: 0 (Emerald Green)
    const beGrid = new THREE.GridHelper(160, 8, 0x10b981, 0x082b1c);
    beGrid.position.set(0, 6, 0);
    (beGrid.material as THREE.Material).transparent = true;
    (beGrid.material as THREE.Material).opacity = 0.22;
    scene.add(beGrid);

    // Database / Schema Layer Plane at Y: -32, Z: -32 (Violet)
    const dbGrid = new THREE.GridHelper(160, 8, 0x8b5cf6, 0x1b1130);
    dbGrid.position.set(0, -32, -32);
    (dbGrid.material as THREE.Material).transparent = true;
    (dbGrid.material as THREE.Material).opacity = 0.25;
    scene.add(dbGrid);

    // 5. Position nodes in 3D space grouped strictly by architectural layer
    const nodePositionMap = new Map<string, THREE.Vector3>();
    const nodeMeshes: { mesh: THREE.Mesh; node: GraphNode; baseColor: THREE.Color }[] = [];

    const nodes = graph?.nodes || [];
    setNodeCount(nodes.length);

    // Classify nodes into architectural tiers
    const feNodes = nodes.filter(
      (n) => n.type === 'frontend_call' || (n.role === 'frontend' && n.type !== 'finding')
    );
    const beNodes = nodes.filter(
      (n) =>
        (n.type === 'backend_route' || (n.role === 'backend' && n.type !== 'schema_model')) &&
        n.type !== 'finding'
    );
    const dbNodes = nodes.filter(
      (n) =>
        n.type === 'schema_model' ||
        Boolean(n.metadata?.model_name) ||
        n.id.startsWith('db:') ||
        n.id.startsWith('schema:')
    );
    const rootCauses = nodes.filter((n) => n.type === 'root_cause');
    const findingNodes = nodes.filter((n) => n.type === 'finding');
    const otherNodes = nodes.filter(
      (n) =>
        !feNodes.includes(n) &&
        !beNodes.includes(n) &&
        !dbNodes.includes(n) &&
        !rootCauses.includes(n) &&
        !findingNodes.includes(n)
    );

    // Position Root Causes (Top alert plane: Y = 68, Z = 16)
    rootCauses.forEach((n, idx) => {
      const pos = new THREE.Vector3(
        (idx - (rootCauses.length - 1) / 2) * 36,
        68,
        16
      );
      nodePositionMap.set(n.id, pos);
    });

    // Position Frontend Layer (Y: 42, Z: 32)
    feNodes.forEach((n, idx) => {
      const count = Math.max(feNodes.length, 1);
      const pos = new THREE.Vector3(
        (idx - (count - 1) / 2) * 26,
        42,
        32 + (idx % 2 === 0 ? 4 : -4)
      );
      nodePositionMap.set(n.id, pos);
    });

    // Position Backend Services Layer (Y: 6, Z: 0)
    beNodes.forEach((n, idx) => {
      const count = Math.max(beNodes.length, 1);
      const pos = new THREE.Vector3(
        (idx - (count - 1) / 2) * 26,
        6,
        (idx % 2 === 0 ? 5 : -5)
      );
      nodePositionMap.set(n.id, pos);
    });

    // Position Database / Schema Layer (Y: -32, Z: -32)
    dbNodes.forEach((n, idx) => {
      const count = Math.max(dbNodes.length, 1);
      const pos = new THREE.Vector3(
        (idx - (count - 1) / 2) * 26,
        -32,
        -32 + (idx % 2 === 0 ? 4 : -4)
      );
      nodePositionMap.set(n.id, pos);
    });

    // Position Remaining/Shared Component Nodes (Y: -12, Z: 10)
    otherNodes.forEach((n, idx) => {
      const count = Math.max(otherNodes.length, 1);
      const pos = new THREE.Vector3(
        (idx - (count - 1) / 2) * 22,
        -12,
        10
      );
      nodePositionMap.set(n.id, pos);
    });

    // Position Finding Nodes: offset near their connected target if possible
    findingNodes.forEach((n, idx) => {
      const targetEdge = graph?.edges?.find((e) => e.target === n.id || e.source === n.id);
      const anchorNodeId = targetEdge ? (targetEdge.source === n.id ? targetEdge.target : targetEdge.source) : null;
      const anchorPos = anchorNodeId ? nodePositionMap.get(anchorNodeId) : null;

      if (anchorPos) {
        const offsetAngle = (idx % 4) * (Math.PI / 2);
        const pos = new THREE.Vector3(
          anchorPos.x + Math.cos(offsetAngle) * 12,
          anchorPos.y + 12,
          anchorPos.z + Math.sin(offsetAngle) * 8
        );
        nodePositionMap.set(n.id, pos);
      } else {
        const pos = new THREE.Vector3(
          (idx - (findingNodes.length - 1) / 2) * 24,
          24,
          18
        );
        nodePositionMap.set(n.id, pos);
      }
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
        geom = new THREE.OctahedronGeometry(5.2);
        colorHex = 0x8b5cf6; // Violet
      } else if (node.type === 'root_cause') {
        geom = new THREE.DodecahedronGeometry(6.5);
        colorHex = 0xf43f5e; // Radiant rose
      } else if (node.type === 'component_file') {
        geom = new THREE.BoxGeometry(5.5, 5.5, 5.5);
        colorHex = 0xf59e0b; // Warm amber
      } else {
        // Finding / defect node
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

    // 6. Create 3D Connecting Edges (Distinguish Confirmed vs Inferred)
    const edges = graph?.edges || [];
    const edgeLines: THREE.Line[] = [];
    const particlePositions: number[] = [];

    edges.forEach((edge) => {
      const startPos = nodePositionMap.get(edge.source);
      const endPos = nodePositionMap.get(edge.target);
      if (!startPos || !endPos) return;

      const midPoint = new THREE.Vector3().addVectors(startPos, endPos).multiplyScalar(0.5);
      midPoint.y += 10; // Arched curve in 3D

      const curve = new THREE.QuadraticBezierCurve3(startPos, midPoint, endPos);
      const points = curve.getPoints(24);
      const geom = new THREE.BufferGeometry().setFromPoints(points);

      const isMismatch = edge.is_mismatch || edge.type === 'flags_issue';
      const isInferred = Boolean(
        edge.is_inferred ||
        (edge.metadata && (edge.metadata.isInferred || edge.metadata.candidate)) ||
        edge.id.includes('inferred') ||
        edge.id.includes('candidate')
      );

      const edgeColor = isMismatch ? 0xccff00 : (isInferred ? 0x94a3b8 : 0x00f0ff);

      let line: THREE.Line;
      if (isInferred) {
        // Dashed edge for candidate / inferred relationships
        const mat = new THREE.LineDashedMaterial({
          color: edgeColor,
          transparent: true,
          opacity: 0.65,
          dashSize: 3,
          gapSize: 2,
        });
        line = new THREE.Line(geom, mat);
        line.computeLineDistances();
      } else {
        // Solid edge for confirmed relationships
        const mat = new THREE.LineBasicMaterial({
          color: edgeColor,
          transparent: true,
          opacity: isMismatch ? 0.9 : 0.45,
        });
        line = new THREE.Line(geom, mat);
      }

      scene.add(line);
      edgeLines.push(line);

      // Only add animated flowing particles along confirmed edges if reduced-motion is not requested
      if (!isInferred && !isReducedMotion) {
        for (let i = 0; i < points.length; i += 4) {
          particlePositions.push(points[i].x, points[i].y, points[i].z);
        }
      }
    });

    // Particles system for flow visualization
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

    stateRef.current.resetCamera = () => {
      sphericalTheta = 0;
      sphericalPhi = Math.PI / 3;
      cameraRadius = 180;
      updateCameraPos();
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

    // 8. Animation Loop with Reduced-Motion Awareness
    let animId: number;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsedTime = clock.getElapsedTime();

      // Slow orbital drift (disabled under reduced motion)
      if (stateRef.current.autoRotate && !isDragging && !isReducedMotion) {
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
          mat.emissiveIntensity = isReducedMotion ? 0.9 : 0.8 + Math.sin(elapsedTime * 6) * 0.2;
          mesh.scale.setScalar(1.25);
        } else if (isFinding) {
          mat.emissive.copy(baseColor);
          mat.emissiveIntensity = isReducedMotion ? 0.5 : 0.4 + Math.sin(elapsedTime * 4) * 0.3;
          mesh.scale.setScalar(isReducedMotion ? 1.05 : 1.0 + Math.sin(elapsedTime * 3) * 0.08);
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
    stateRef.current.resetCamera();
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
          {onSwitchTo2D && (
            <button
              className="btn-toolbar"
              onClick={onSwitchTo2D}
              title="Return to 2D Flow Graph"
              style={{ borderColor: 'rgba(0, 240, 255, 0.4)', color: '#00f0ff' }}
            >
              <Layers size={13} />
              <span>Return to 2D</span>
            </button>
          )}
          <button
            className={`btn-toolbar ${autoRotate ? 'active' : ''}`}
            onClick={() => setAutoRotate(!autoRotate)}
            title={autoRotate ? 'Pause Orbit' : 'Start Orbit'}
            disabled={isReducedMotion}
          >
            {autoRotate && !isReducedMotion ? <Pause size={13} /> : <Play size={13} />}
            <span>{autoRotate && !isReducedMotion ? 'Rotating' : 'Static'}</span>
          </button>
          <button className="btn-toolbar" onClick={resetView} title="Reset Camera">
            <RotateCcw size={13} />
            <span>Reset View</span>
          </button>
        </div>
      </div>

      {/* Layer-Aware Legend */}
      <div className="canvas-3d-legend">
        <div className="legend-item"><span className="legend-dot fe" /> Frontend Layer</div>
        <div className="legend-item"><span className="legend-dot be" /> Backend Services</div>
        <div className="legend-item"><span className="legend-dot schema" /> Database Schema</div>
        <div className="legend-item"><span className="legend-dot defect" /> Issues / Findings</div>
        <div className="legend-item" title="Candidate change impact or inferred relationship">
          <span style={{ display: 'inline-block', width: 14, height: 2, borderBottom: '2px dashed #94a3b8', marginRight: 5 }} />
          Inferred Edge
        </div>
      </div>
    </div>
  );
}
