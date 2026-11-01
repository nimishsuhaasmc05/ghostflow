import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GraphView } from '../GraphView';
import { mockScanReport, mockFinding1 } from './mockData';

describe('GraphView Component', () => {
  it('renders graph container, legend items, and controls', () => {
    const onSelectNode = vi.fn();
    const onSelectFinding = vi.fn();

    render(
      <GraphView
        graph={mockScanReport.graph!}
        selectedFinding={mockFinding1}
        selectedNode={null}
        onSelectNode={onSelectNode}
        onSelectFinding={onSelectFinding}
        findings={[mockFinding1]}
      />
    );

    // Legend items
    expect(screen.getByText('Frontend Call')).toBeInTheDocument();
    expect(screen.getByText('Backend Route')).toBeInTheDocument();
    expect(screen.getByText('Schema Model')).toBeInTheDocument();
    expect(screen.getByText('Issue / Finding')).toBeInTheDocument();
    expect(screen.getByText('Mismatch Path')).toBeInTheDocument();

    // Active finding indicator
    expect(screen.getByText('Path: API003')).toBeInTheDocument();

    // ReactFlow components
    expect(screen.getByTestId('rf__wrapper')).toBeInTheDocument();
    expect(screen.getByTestId('rf__background')).toBeInTheDocument();
    expect(screen.getByTestId('rf__controls')).toBeInTheDocument();
    expect(screen.getByTestId('rf__minimap')).toBeInTheDocument();

    // Clear active finding selection
    const clearBtn = screen.getByTitle('Clear selection');
    fireEvent.click(clearBtn);
    expect(onSelectFinding).toHaveBeenCalledWith(null);
  });

  it('renders gracefully without active finding', () => {
    render(
      <GraphView
        graph={{ nodes: [], edges: [] }}
        selectedFinding={null}
        selectedNode={null}
        onSelectNode={vi.fn()}
        onSelectFinding={vi.fn()}
        findings={[]}
      />
    );

    expect(screen.getByText('Frontend Call')).toBeInTheDocument();
    expect(screen.queryByText(/Path:/)).not.toBeInTheDocument();
    expect(screen.getByTestId('rf__wrapper')).toBeInTheDocument();
  });

  it('switches to 3D Orbit view and allows switching back to 2D via fallback or toolbar', () => {
    render(
      <GraphView
        graph={mockScanReport.graph!}
        selectedFinding={mockFinding1}
        selectedNode={null}
        onSelectNode={vi.fn()}
        onSelectFinding={vi.fn()}
        findings={[mockFinding1]}
      />
    );

    const toggle3D = screen.getByRole('button', { name: /3D Orbit/i });
    fireEvent.click(toggle3D);

    // In JSDOM without WebGL context, fallback is rendered with recovery button
    expect(screen.getByText(/3D Architecture Space/i)).toBeInTheDocument();

    const switch2DBtn = screen.getByRole('button', { name: /Switch to 2D Flow Graph/i });
    expect(switch2DBtn).toBeInTheDocument();
    fireEvent.click(switch2DBtn);

    // Confirms return to ReactFlow 2D view
    expect(screen.getByTestId('rf__wrapper')).toBeInTheDocument();
  });
});
