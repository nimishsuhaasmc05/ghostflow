import { useMemo, useEffect, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  NodeProps,
  Edge,
  Node,
  useNodesState,
  useEdgesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  Box,
  Layers,
  Search,
  Eye,
  X,
  FileCode,
} from 'lucide-react';
import { ArchitectureCanvas3D } from './ArchitectureCanvas3D';
import { useTheme } from './context/ThemeContext';
import type { DependencyGraph, Finding, GraphNode, RootCauseCandidate } from './types';

// Custom Node for Frontend API Calls
function CallNodeComponent({ data, selected }: NodeProps) {
  const node = data.node as GraphNode;
  const isHighlighted = Boolean(data.isHighlighted);
  const method = String(node.metadata.method || 'GET').toUpperCase();
  const methodClass = method === 'GET' ? 'method-get' : method === 'POST' ? 'method-post' : 'method-other';

  return (
    <div className={`rf-node rf-call-node ${selected ? 'rf-selected' : ''} ${isHighlighted ? 'rf-highlighted' : ''}`}>
      <Handle type="target" position={Position.Left} className="rf-handle" />
      <div className="rf-node-top">
        <span className={`rf-badge ${methodClass}`}>{method}</span>
        <span className="rf-node-role">frontend</span>
      </div>
      <div className="rf-node-title" title={node.label}>{node.label}</div>
      <div className="rf-node-sub">{node.sublabel}</div>
      <Handle type="source" position={Position.Right} className="rf-handle" />
    </div>
  );
}

// Custom Node for Backend Routes
function RouteNodeComponent({ data, selected }: NodeProps) {
  const node = data.node as GraphNode;
  const isHighlighted = Boolean(data.isHighlighted);
  const method = String(node.metadata.method || 'GET').toUpperCase();
  const methodClass = method === 'GET' ? 'method-get' : method === 'POST' ? 'method-post' : 'method-other';

  return (
    <div className={`rf-node rf-route-node ${selected ? 'rf-selected' : ''} ${isHighlighted ? 'rf-highlighted' : ''}`}>
      <Handle type="target" position={Position.Left} className="rf-handle" />
      <div className="rf-node-top">
        <span className={`rf-badge ${methodClass}`}>{method}</span>
        <span className="rf-node-role be-role">FastAPI</span>
      </div>
      <div className="rf-node-title" title={node.label}>{node.label}</div>
      <div className="rf-node-sub">{node.sublabel}</div>
      <Handle type="source" position={Position.Right} className="rf-handle" />
    </div>
  );
}

// Custom Node for Schema Models (TypeScript / Pydantic)
function SchemaNodeComponent({ data, selected }: NodeProps) {
  const node = data.node as GraphNode;
  const isHighlighted = Boolean(data.isHighlighted);
  const isBackend = node.role === 'backend';

  return (
    <div className={`rf-node rf-schema-node ${selected ? 'rf-selected' : ''} ${isHighlighted ? 'rf-highlighted' : ''}`}>
      <Handle type="target" position={Position.Left} className="rf-handle" />
      <div className="rf-node-top">
        <span className={`rf-badge ${isBackend ? 'badge-pydantic' : 'badge-ts'}`}>
          {isBackend ? 'Pydantic' : 'TypeScript'}
        </span>
        <Layers size={13} className="rf-schema-icon" />
      </div>
      <div className="rf-node-title" title={node.label}>{node.label}</div>
      <div className="rf-node-sub">{node.sublabel}</div>
      <Handle type="source" position={Position.Right} className="rf-handle" />
    </div>
  );
}

// Custom Node for Findings (Issues)
function FindingNodeComponent({ data, selected }: NodeProps) {
  const node = data.node as GraphNode;
  const isHighlighted = Boolean(data.isHighlighted);
  const severity = node.severity || 'high';

  return (
    <div className={`rf-node rf-finding-node severity-${severity} ${selected ? 'rf-selected' : ''} ${isHighlighted ? 'rf-highlighted' : ''}`}>
      <Handle type="target" position={Position.Top} className="rf-handle" />
      <div className="rf-node-top">
        <span className={`rf-badge badge-${severity}`}>{severity}</span>
        <AlertTriangle size={13} className="rf-alert-icon" />
      </div>
      <div className="rf-node-title" title={node.label}>{node.label}</div>
      <div className="rf-node-sub">{node.sublabel}</div>
      <Handle type="source" position={Position.Bottom} className="rf-handle" />
    </div>
  );
}

// Custom Node for Root Cause Candidates
function RootCauseNodeComponent({ data, selected }: NodeProps) {
  const node = data.node as GraphNode;
  const isHighlighted = Boolean(data.isHighlighted);
  const state = String(node.metadata?.state || 'CONFIRMED');
  const stateClass = state === 'CONFIRMED' ? 'badge-confirmed' : state === 'LIKELY' ? 'badge-likely' : 'badge-possible';

  return (
    <div className={`rf-node rf-root-cause-node ${selected ? 'rf-selected' : ''} ${isHighlighted ? 'rf-highlighted' : ''}`}>
      <Handle type="target" position={Position.Top} className="rf-handle" />
      <div className="rf-node-top">
        <span className={`rf-badge ${stateClass}`}>{state}</span>
        <span className="rf-node-role rc-role">ROOT CAUSE</span>
      </div>
      <div className="rf-node-title" title={node.label}>{node.label}</div>
      <div className="rf-node-sub">{node.sublabel}</div>
      <Handle type="source" position={Position.Bottom} className="rf-handle" />
    </div>
  );
}

// Custom Node for Affected Component Files
function ComponentFileNodeComponent({ data, selected }: NodeProps) {
  const node = data.node as GraphNode;
  const isHighlighted = Boolean(data.isHighlighted);

  return (
    <div className={`rf-node rf-file-node ${selected ? 'rf-selected' : ''} ${isHighlighted ? 'rf-highlighted' : ''}`}>
      <Handle type="target" position={Position.Top} className="rf-handle" />
      <div className="rf-node-top">
        <span className="rf-badge badge-file">COMPONENT</span>
        <Box size={13} className="rf-file-icon" />
      </div>
      <div className="rf-node-title" title={node.label}>{node.label}</div>
      <div className="rf-node-sub">{node.sublabel}</div>
      <Handle type="source" position={Position.Bottom} className="rf-handle" />
    </div>
  );
}

const nodeTypes = {
  frontend_call: CallNodeComponent,
  backend_route: RouteNodeComponent,
  schema_model: SchemaNodeComponent,
  finding: FindingNodeComponent,
  root_cause: RootCauseNodeComponent,
  component_file: ComponentFileNodeComponent,
};

interface GraphViewProps {
  graph: DependencyGraph;
  selectedFinding: Finding | null;
  selectedRootCause?: RootCauseCandidate | null;
  selectedNode: GraphNode | null;
  onSelectNode: (node: GraphNode | null) => void;
  onSelectFinding: (finding: Finding | null) => void;
  onSelectRootCause?: (rc: RootCauseCandidate | null) => void;
  findings: Finding[];
}

export function GraphView({
  graph,
  selectedFinding,
  selectedRootCause = null,
  selectedNode,
  onSelectNode,
  onSelectFinding,
  onSelectRootCause,
  findings,
}: GraphViewProps) {
  const { isReducedMotion } = useTheme();
  const [viewDimension, setViewDimension] = useState<'2d' | '3d'>('2d');
  const [searchQuery, setSearchQuery] = useState('');
  const [componentFilter, setComponentFilter] = useState<'all' | 'frontend' | 'backend' | 'schema' | 'finding'>('all');
  const [focusMode, setFocusMode] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);

  // Compute 1-hop connected node IDs when focusMode is active
  const focusedNodeIds = useMemo(() => {
    if (!focusMode) return null;
    const targetId = selectedNode?.id || (selectedFinding ? `finding:${selectedFinding.id}` : null) || (selectedRootCause ? `root_cause:${selectedRootCause.id}` : null);
    if (!targetId) return null;
    const set = new Set<string>([targetId]);
    graph.edges.forEach((e) => {
      if (e.source === targetId) set.add(e.target);
      if (e.target === targetId) set.add(e.source);
    });
    return set;
  }, [focusMode, selectedNode, selectedFinding, selectedRootCause, graph.edges]);

  // Compute search matches
  const searchMatchedNodeIds = useMemo(() => {
    if (!searchQuery.trim()) return new Set<string>();
    const q = searchQuery.toLowerCase().trim();
    const set = new Set<string>();
    graph.nodes.forEach((n) => {
      if (
        n.label.toLowerCase().includes(q) ||
        (n.sublabel && n.sublabel.toLowerCase().includes(q)) ||
        (n.file && n.file.toLowerCase().includes(q)) ||
        (n.metadata?.method && String(n.metadata.method).toLowerCase().includes(q))
      ) {
        set.add(n.id);
      }
    });
    return set;
  }, [graph.nodes, searchQuery]);

  // Compute highlighted IDs based on selected root cause or finding
  const highlightedNodeIds = useMemo(() => {
    if (selectedRootCause) {
      const set = new Set<string>(selectedRootCause.node_ids || []);
      set.add(`root_cause:${selectedRootCause.id}`);
      return set;
    }
    if (!selectedFinding) {
      if (selectedNode) return new Set([selectedNode.id]);
      return new Set<string>();
    }
    const set = new Set<string>(selectedFinding.node_ids || []);
    set.add(`finding:${selectedFinding.id}`);
    return set;
  }, [selectedRootCause, selectedFinding, selectedNode]);

  const highlightedEdgeIds = useMemo(() => {
    if (selectedRootCause) {
      return new Set<string>(selectedRootCause.edge_ids || []);
    }
    if (!selectedFinding) return new Set<string>();
    return new Set<string>(selectedFinding.edge_ids || []);
  }, [selectedRootCause, selectedFinding]);

  // Filter nodes based on category and focus mode
  const filteredNodes = useMemo(() => {
    return graph.nodes.filter((n) => {
      if (componentFilter === 'frontend' && n.type !== 'frontend_call') return false;
      if (componentFilter === 'backend' && n.type !== 'backend_route') return false;
      if (componentFilter === 'schema' && n.type !== 'schema_model') return false;
      if (componentFilter === 'finding' && n.type !== 'finding' && n.type !== 'root_cause') return false;

      if (focusedNodeIds && !focusedNodeIds.has(n.id)) return false;
      return true;
    });
  }, [graph.nodes, componentFilter, focusedNodeIds]);

  const visibleNodeIdSet = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes]);

  // Transform graph.nodes to ReactFlow nodes
  const initialNodes: Node[] = useMemo(() => {
    return filteredNodes.map((n) => {
      const isHighlighted = highlightedNodeIds.has(n.id) || searchMatchedNodeIds.has(n.id);
      const isDirectSelected = Boolean(
        selectedNode?.id === n.id ||
        (selectedFinding && n.id === `finding:${selectedFinding.id}`) ||
        (selectedRootCause && n.id === `root_cause:${selectedRootCause.id}`)
      );
      return {
        id: n.id,
        type: n.type,
        position: n.position,
        data: {
          node: n,
          isHighlighted,
        },
        selected: isDirectSelected,
      };
    });
  }, [filteredNodes, highlightedNodeIds, searchMatchedNodeIds, selectedNode, selectedFinding, selectedRootCause]);

  // Transform graph.edges to ReactFlow edges
  const initialEdges: Edge[] = useMemo(() => {
    const isAnySelected = selectedRootCause !== null || selectedFinding !== null;
    return graph.edges
      .filter((e) => visibleNodeIdSet.has(e.source) && visibleNodeIdSet.has(e.target))
      .map((e) => {
        const isHighlighted = highlightedEdgeIds.has(e.id);
        const isDimmed = isAnySelected && !isHighlighted;
        const isInferred = Boolean(
          e.is_inferred ||
          (e.metadata && (e.metadata.isInferred || e.metadata.candidate)) ||
          e.id.includes('inferred') ||
          e.id.includes('candidate')
        );

        let strokeColor = '#3a4b60';
        if (e.is_mismatch) strokeColor = '#ff9e84';
        if (isHighlighted) strokeColor = '#ff7b54';

        return {
          id: e.id,
          source: e.source,
          target: e.target,
          type: 'smoothstep',
          animated: e.is_mismatch || isHighlighted,
          label: e.label,
          labelStyle: { fill: isHighlighted ? '#ffc3a8' : '#8898aa', fontSize: 10, fontFamily: 'DM Mono' },
          labelBgStyle: { fill: '#0e141d', fillOpacity: 0.85, rx: 4, ry: 4 },
          style: {
            stroke: strokeColor,
            strokeWidth: isHighlighted ? 2.5 : e.is_mismatch ? 2 : 1.5,
            opacity: isDimmed ? 0.2 : 1,
            strokeDasharray: isInferred ? '5,5' : undefined,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: strokeColor,
            width: 15,
            height: 15,
          },
        };
      });
  }, [graph.edges, visibleNodeIdSet, highlightedEdgeIds, selectedFinding, selectedRootCause]);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  // Synchronize state when selections change
  useEffect(() => {
    setNodes(initialNodes);
  }, [initialNodes, setNodes]);

  useEffect(() => {
    setEdges(initialEdges);
  }, [initialEdges, setEdges]);

  function handleNodeClick(_event: React.MouseEvent, clickedNode: Node) {
    const rawNode = graph.nodes.find((n) => n.id === clickedNode.id) || null;
    onSelectNode(rawNode);
    setInspectorOpen(true);

    if (rawNode && rawNode.type === 'finding') {
      const matchFinding = findings.find((f) => `finding:${f.id}` === rawNode.id);
      if (matchFinding) {
        onSelectFinding(matchFinding);
      }
    } else if (rawNode && rawNode.type === 'root_cause' && onSelectRootCause) {
      const rcId = rawNode.metadata?.root_cause_id as string;
      if (rcId) {
        onSelectRootCause({
          id: rcId,
          title: rawNode.label,
          category: String(rawNode.metadata?.category || ''),
          state: (rawNode.metadata?.state as any) || 'CONFIRMED',
          confidence: Number(rawNode.metadata?.confidence || 1.0),
          severity: (rawNode.severity as any) || 'high',
          finding_ids: (rawNode.metadata?.finding_ids as string[]) || [],
          affected_components: (rawNode.metadata?.affected_components as string[]) || [],
          evidence: [],
          description: String(rawNode.metadata?.description || ''),
          recommended_action: String(rawNode.metadata?.recommended_action || ''),
          suggested_order: Number(rawNode.metadata?.suggested_order || 1),
          node_ids: (rawNode.metadata?.node_ids as string[]) || [],
          edge_ids: (rawNode.metadata?.edge_ids as string[]) || [],
          impact_summary: String(rawNode.metadata?.impact_summary || ''),
          shared_entity: (rawNode.metadata?.shared_entity as string) || null,
        });
      }
    }
  }

  function handlePaneClick() {
    onSelectNode(null);
  }

  // Selected node stats
  const selectedNodeInbound = useMemo(() => {
    if (!selectedNode) return 0;
    return graph.edges.filter((e) => e.target === selectedNode.id).length;
  }, [selectedNode, graph.edges]);

  const selectedNodeOutbound = useMemo(() => {
    if (!selectedNode) return 0;
    return graph.edges.filter((e) => e.source === selectedNode.id).length;
  }, [selectedNode, graph.edges]);

  return (
    <div className="graph-container">
      {/* Top Filter and Controls Bar */}
      <div className="graph-filter-bar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 14px', background: '#0b1118', borderBottom: '1px solid #1e293b', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', background: '#0f172a', border: '1px solid #334155', borderRadius: 6, padding: '3px 8px', gap: 6 }}>
            <Search size={13} style={{ color: '#94a3b8' }} />
            <input
              type="text"
              placeholder="Search nodes or endpoints..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ background: 'transparent', border: 'none', color: '#f1f5f9', fontSize: '0.78rem', outline: 'none', width: 160 }}
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}>
                <X size={12} />
              </button>
            )}
          </div>

          {/* Component Filter Buttons */}
          <div className="component-filter-group" style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className={`filter-chip ${componentFilter === 'all' ? 'active' : ''}`}
              onClick={() => setComponentFilter('all')}
              style={{ padding: '3px 9px', borderRadius: 12, fontSize: '0.73rem', border: '1px solid', borderColor: componentFilter === 'all' ? '#00f0ff' : '#334155', background: componentFilter === 'all' ? 'rgba(0, 240, 255, 0.15)' : 'transparent', color: componentFilter === 'all' ? '#00f0ff' : '#94a3b8', cursor: 'pointer' }}
            >
              All ({graph.nodes.length})
            </button>
            <button
              type="button"
              className={`filter-chip ${componentFilter === 'frontend' ? 'active' : ''}`}
              onClick={() => setComponentFilter('frontend')}
              style={{ padding: '3px 9px', borderRadius: 12, fontSize: '0.73rem', border: '1px solid', borderColor: componentFilter === 'frontend' ? '#38bdf8' : '#334155', background: componentFilter === 'frontend' ? 'rgba(56, 189, 248, 0.15)' : 'transparent', color: componentFilter === 'frontend' ? '#38bdf8' : '#94a3b8', cursor: 'pointer' }}
            >
              Frontend
            </button>
            <button
              type="button"
              className={`filter-chip ${componentFilter === 'backend' ? 'active' : ''}`}
              onClick={() => setComponentFilter('backend')}
              style={{ padding: '3px 9px', borderRadius: 12, fontSize: '0.73rem', border: '1px solid', borderColor: componentFilter === 'backend' ? '#4ade80' : '#334155', background: componentFilter === 'backend' ? 'rgba(74, 222, 128, 0.15)' : 'transparent', color: componentFilter === 'backend' ? '#4ade80' : '#94a3b8', cursor: 'pointer' }}
            >
              Backend
            </button>
            <button
              type="button"
              className={`filter-chip ${componentFilter === 'schema' ? 'active' : ''}`}
              onClick={() => setComponentFilter('schema')}
              style={{ padding: '3px 9px', borderRadius: 12, fontSize: '0.73rem', border: '1px solid', borderColor: componentFilter === 'schema' ? '#c084fc' : '#334155', background: componentFilter === 'schema' ? 'rgba(192, 132, 252, 0.15)' : 'transparent', color: componentFilter === 'schema' ? '#c084fc' : '#94a3b8', cursor: 'pointer' }}
            >
              Schema/DB
            </button>
            <button
              type="button"
              className={`filter-chip ${componentFilter === 'finding' ? 'active' : ''}`}
              onClick={() => setComponentFilter('finding')}
              style={{ padding: '3px 9px', borderRadius: 12, fontSize: '0.73rem', border: '1px solid', borderColor: componentFilter === 'finding' ? '#f87171' : '#334155', background: componentFilter === 'finding' ? 'rgba(248, 113, 113, 0.15)' : 'transparent', color: componentFilter === 'finding' ? '#f87171' : '#94a3b8', cursor: 'pointer' }}
            >
              Issues
            </button>
          </div>

          {/* Focus Mode Toggle */}
          <button
            type="button"
            className={`btn-focus-mode ${focusMode ? 'active' : ''}`}
            onClick={() => setFocusMode(!focusMode)}
            title="Focus Mode: Isolate selected node and its direct 1-hop connections"
            style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 6, fontSize: '0.73rem', border: '1px solid', borderColor: focusMode ? '#eab308' : '#334155', background: focusMode ? 'rgba(234, 179, 8, 0.15)' : 'transparent', color: focusMode ? '#facc15' : '#94a3b8', cursor: 'pointer' }}
          >
            <Eye size={12} />
            <span>Focus Mode {focusMode ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <div className="graph-toolbar-right" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="graph-view-toggle" role="group" aria-label="Graph visualization mode">
            <button
              type="button"
              className={`btn-dim-toggle ${viewDimension === '2d' ? 'active' : ''}`}
              onClick={() => setViewDimension('2d')}
              title="2D Flow Graph"
            >
              <Layers size={13} />
              <span>2D Flow</span>
            </button>
            <button
              type="button"
              className={`btn-dim-toggle ${viewDimension === '3d' ? 'active' : ''}`}
              onClick={() => setViewDimension('3d')}
              title="3D WebGL Architecture Space"
            >
              <Box size={13} />
              <span>3D Orbit</span>
            </button>
          </div>

          {selectedFinding && (
            <div className="active-finding-pill">
              <AlertTriangle size={13} />
              <span>Path: {selectedFinding.rule_id}</span>
              <button onClick={() => onSelectFinding(null)} title="Clear selection">×</button>
            </div>
          )}
        </div>
      </div>

      {/* Sub-Legend Toolbar */}
      <div className="graph-toolbar" style={{ top: 44 }}>
        <div className="graph-legend">
          <div className="legend-item"><span className="legend-dot dot-call" /> Frontend Call</div>
          <div className="legend-item"><span className="legend-dot dot-route" /> Backend Route</div>
          <div className="legend-item"><span className="legend-dot dot-schema" /> Schema Model</div>
          <div className="legend-item"><span className="legend-dot dot-finding" /> Issue / Finding</div>
          <div className="legend-item"><span className="legend-dot dot-mismatch" /> Mismatch Path</div>
          <div className="legend-item" title="Candidate change impact or inferred relationship">
            <span style={{ display: 'inline-block', width: 14, height: 2, borderBottom: '2px dashed #94a3b8', marginRight: 5 }} />
            Inferred Edge
          </div>
        </div>
      </div>

      {viewDimension === '3d' ? (
        <ArchitectureCanvas3D
          graph={graph}
          selectedNodeId={selectedNode?.id || (selectedFinding ? `finding:${selectedFinding.id}` : null)}
          onSelectNode={(n) => {
            onSelectNode(n);
            setInspectorOpen(true);
            if (n.type === 'finding') {
              const findingId = n.metadata.finding_id || n.id.replace('finding:', '');
              const match = findings.find((f) => f.id === findingId || `finding:${f.id}` === n.id);
              if (match) onSelectFinding(match);
            }
          }}
          findings={findings}
          isReducedMotion={isReducedMotion}
          onSwitchTo2D={() => setViewDimension('2d')}
        />
      ) : (
        <div style={{ position: 'relative', width: '100%', height: 'calc(100% - 44px)' }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={handleNodeClick}
            onPaneClick={handlePaneClick}
            nodeTypes={nodeTypes}
            fitView
            minZoom={0.2}
            maxZoom={1.5}
            attributionPosition="bottom-left"
          >
            <Background color="#1a2433" gap={20} size={1} />
            <Controls className="rf-controls-custom" />
            <MiniMap
              className="rf-minimap-custom"
              nodeColor={(n) => {
                if (n.type === 'frontend_call') return '#5891f5';
                if (n.type === 'backend_route') return '#9cdb48';
                if (n.type === 'schema_model') return '#aa82ff';
                if (n.type === 'finding') return '#ff6b4a';
                return '#334455';
              }}
              maskColor="rgba(8, 12, 18, 0.75)"
            />
          </ReactFlow>
        </div>
      )}

      {/* Node Inspector Drawer (shared across 2D & 3D space) */}
      {selectedNode && inspectorOpen && (
        <div
          className="node-inspector-drawer"
          style={{
            position: 'absolute',
            top: 48,
            right: 14,
            width: 290,
            background: '#0e141d',
            border: '1px solid #263345',
            borderRadius: 8,
            boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
            padding: 14,
            zIndex: 20,
            color: '#e2e8f0',
            fontSize: '0.82rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, borderBottom: '1px solid #1e293b', paddingBottom: 8 }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: '#38bdf8' }}>
              Node Inspector
            </span>
            <button
              type="button"
              onClick={() => setInspectorOpen(false)}
              style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 2 }}
              title="Close inspector"
            >
              <X size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="count-badge" style={{ fontSize: '0.7rem' }}>{selectedNode.type}</span>
              <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>{selectedNode.role}</span>
            </div>
            <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#f8fafc', wordBreak: 'break-word' }}>
              {selectedNode.label}
            </div>
            {selectedNode.sublabel && (
              <div style={{ color: '#94a3b8', fontFamily: 'monospace', fontSize: '0.75rem' }}>
                {selectedNode.sublabel}
              </div>
            )}
            {selectedNode.file && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#64748b', fontSize: '0.75rem', marginTop: 4 }}>
                <FileCode size={12} />
                <span style={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>
                  {selectedNode.file}:{selectedNode.line || 1}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', gap: 12, marginTop: 8, padding: '6px 8px', background: '#141d28', borderRadius: 6, fontSize: '0.75rem' }}>
              <div><b>{selectedNodeInbound}</b> <span style={{ color: '#94a3b8' }}>Inbound</span></div>
              <div><b>{selectedNodeOutbound}</b> <span style={{ color: '#94a3b8' }}>Outbound</span></div>
            </div>

            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <button
                type="button"
                onClick={() => setFocusMode(!focusMode)}
                style={{ flex: 1, padding: '5px 8px', borderRadius: 4, background: focusMode ? 'rgba(234, 179, 8, 0.2)' : '#1e293b', border: '1px solid', borderColor: focusMode ? '#eab308' : '#334155', color: focusMode ? '#facc15' : '#e2e8f0', fontSize: '0.75rem', cursor: 'pointer' }}
              >
                {focusMode ? 'Exit Focus' : 'Focus Node'}
              </button>
              <button
                type="button"
                onClick={() => onSelectNode(null)}
                style={{ padding: '5px 8px', borderRadius: 4, background: '#1e293b', border: '1px solid #334155', color: '#94a3b8', fontSize: '0.75rem', cursor: 'pointer' }}
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
