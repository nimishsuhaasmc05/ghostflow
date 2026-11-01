import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ProjectConnect } from '../ProjectConnect';
import * as api from '../api';

vi.mock('../api', () => ({
  validateGitHubRepo: vi.fn(),
  getSampleProjects: vi.fn(),
}));

describe('ProjectConnect Component', () => {
  const mockOnSelectProject = vi.fn();
  const mockOnClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    (api.getSampleProjects as any).mockResolvedValue([
      {
        id: 'demo-project',
        name: 'Demo Project (Starter)',
        path: './fixtures/demo-project',
        description: 'Reference React + FastAPI project with intentional method and parameter drift.',
        stack: 'React / TS + FastAPI / Pydantic',
        has_openapi: false,
      },
      {
        id: 'ecommerce-app',
        name: 'Ecommerce Application',
        path: './fixtures/ecommerce-app',
        description: 'Multi-service scenario with cart method and path parameter mismatches.',
        stack: 'React + Axios + FastAPI',
        has_openapi: false,
      },
    ]);
  });

  it('renders modal with Local Project and GitHub tabs', async () => {
    render(
      <ProjectConnect
        onSelectProject={mockOnSelectProject}
        onClose={mockOnClose}
      />
    );

    expect(screen.getByText('Connect a Codebase')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Local Project/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /GitHub Repository/i })).toBeInTheDocument();
  });

  it('allows selecting preset benchmark projects and launches scan', async () => {
    render(
      <ProjectConnect
        onSelectProject={mockOnSelectProject}
        onClose={mockOnClose}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Demo Project (Starter)')).toBeInTheDocument();
    });

    const launchBtn = screen.getByRole('button', { name: /Launch Diagnostic Scan/i });
    fireEvent.click(launchBtn);

    expect(mockOnSelectProject).toHaveBeenCalledWith(
      './fixtures/demo-project',
      undefined,
      true,
      false
    );
  });

  it('switches to GitHub tab, validates URL, and shows clone command', async () => {
    (api.validateGitHubRepo as any).mockResolvedValue({
      valid: true,
      url: 'https://github.com/hcp-uw/react-fastapi-starter-template',
      normalized_url: 'https://github.com/hcp-uw/react-fastapi-starter-template',
      owner: 'hcp-uw',
      repo: 'react-fastapi-starter-template',
      message: 'Validated public GitHub repository hcp-uw/react-fastapi-starter-template',
      can_scan_immediately: false,
      suggested_local_path: null,
      read_only: true,
    });

    render(
      <ProjectConnect
        onSelectProject={mockOnSelectProject}
        onClose={mockOnClose}
      />
    );

    const githubTab = screen.getByRole('tab', { name: /GitHub Repository/i });
    fireEvent.click(githubTab);

    const input = screen.getByLabelText(/GitHub repository URL/i);
    fireEvent.change(input, {
      target: { value: 'https://github.com/hcp-uw/react-fastapi-starter-template' },
    });

    const validateBtn = screen.getByRole('button', { name: /Validate/i });
    fireEvent.click(validateBtn);

    await waitFor(() => {
      expect(api.validateGitHubRepo).toHaveBeenCalledWith(
        'https://github.com/hcp-uw/react-fastapi-starter-template'
      );
      expect(screen.getByText(/hcp-uw \/ react-fastapi-starter-template/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Launch Secure Remote Scan/i })).toBeInTheDocument();
    });
  });

  it('launches secure remote scan when Launch Secure Remote Scan button is clicked', async () => {
    (api.validateGitHubRepo as any).mockResolvedValue({
      valid: true,
      url: 'https://github.com/hcp-uw/react-fastapi-starter-template',
      normalized_url: 'https://github.com/hcp-uw/react-fastapi-starter-template',
      owner: 'hcp-uw',
      repo: 'react-fastapi-starter-template',
      message: 'Validated public GitHub repository hcp-uw/react-fastapi-starter-template',
      can_scan_immediately: false,
      suggested_local_path: null,
      read_only: true,
    });

    render(
      <ProjectConnect
        onSelectProject={mockOnSelectProject}
        onClose={mockOnClose}
      />
    );

    const githubTab = screen.getByRole('tab', { name: /GitHub Repository/i });
    fireEvent.click(githubTab);

    const input = screen.getByLabelText(/GitHub repository URL/i);
    fireEvent.change(input, {
      target: { value: 'https://github.com/hcp-uw/react-fastapi-starter-template' },
    });

    const validateBtn = screen.getByRole('button', { name: /Validate/i });
    fireEvent.click(validateBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Launch Secure Remote Scan/i })).toBeInTheDocument();
    });

    const scanBtn = screen.getByRole('button', { name: /Launch Secure Remote Scan/i });
    fireEvent.click(scanBtn);

    expect(mockOnSelectProject).toHaveBeenCalledWith(
      'https://github.com/hcp-uw/react-fastapi-starter-template',
      undefined,
      true,
      true
    );
  });

  it('shows error message when GitHub URL validation fails', async () => {
    (api.validateGitHubRepo as any).mockRejectedValue(
      new Error('Invalid GitHub repository URL format. Expected: https://github.com/owner/repo')
    );

    render(
      <ProjectConnect
        onSelectProject={mockOnSelectProject}
        onClose={mockOnClose}
      />
    );

    const githubTab = screen.getByRole('tab', { name: /GitHub Repository/i });
    fireEvent.click(githubTab);

    const input = screen.getByLabelText(/GitHub repository URL/i);
    fireEvent.change(input, { target: { value: 'invalid-url' } });

    const validateBtn = screen.getByRole('button', { name: /Validate/i });
    fireEvent.click(validateBtn);

    await waitFor(() => {
      expect(screen.getByText(/Invalid GitHub repository URL format/i)).toBeInTheDocument();
    });
  });

  it('invokes onClose when Cancel button is clicked', () => {
    render(
      <ProjectConnect
        onSelectProject={mockOnSelectProject}
        onClose={mockOnClose}
      />
    );

    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    expect(mockOnClose).toHaveBeenCalled();
  });
});

