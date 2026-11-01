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
} from 'lucide-react';
import { ArchitectureCanvas3D } from './ArchitectureCanvas3D';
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
  const [viewDimension, setViewDimension] = useState<'2d' | '3d'>('2d');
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

  // Transform graph.nodes to ReactFlow nodes
  const initialNodes: Node[] = useMemo(() => {
    return graph.nodes.map((n) => {
      const isHighlighted = highlightedNodeIds.has(n.id);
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
  }, [graph.nodes, highlightedNodeIds, selectedNode, selectedFinding, selectedRootCause]);

  // Transform graph.edges to ReactFlow edges
  const initialEdges: Edge[] = useMemo(() => {
    const isAnySelected = selectedRootCause !== null || selectedFinding !== null;
    return graph.edges.map((e) => {
      const isHighlighted = highlightedEdgeIds.has(e.id);
      const isDimmed = isAnySelected && !isHighlighted;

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
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
          width: 15,
          height: 15,
        },
      };
    });
  }, [graph.edges, highlightedEdgeIds, selectedFinding, selectedRootCause]);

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

  return (
    <div className="graph-container">
      <div className="graph-toolbar">
        <div className="graph-legend">
          <div className="legend-item"><span className="legend-dot dot-call" /> Frontend Call</div>
          <div className="legend-item"><span className="legend-dot dot-route" /> Backend Route</div>
          <div className="legend-item"><span className="legend-dot dot-schema" /> Schema Model</div>
          <div className="legend-item"><span className="legend-dot dot-finding" /> Issue / Finding</div>
          <div className="legend-item"><span className="legend-dot dot-mismatch" /> Mismatch Path</div>
        </div>

        <div className="graph-toolbar-right">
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

      {viewDimension === '3d' ? (
        <ArchitectureCanvas3D
          graph={graph}
          selectedNodeId={selectedNode?.id || (selectedFinding ? `finding:${selectedFinding.id}` : null)}
          onSelectNode={(n) => {
            onSelectNode(n);
            if (n.type === 'finding') {
              const findingId = n.metadata.finding_id || n.id.replace('finding:', '');
              const match = findings.find((f) => f.id === findingId || `finding:${f.id}` === n.id);
              if (match) onSelectFinding(match);
            }
          }}
          findings={findings}
          onSwitchTo2D={() => setViewDimension('2d')}
        />
      ) : (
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
      )}
    </div>
  );
}
