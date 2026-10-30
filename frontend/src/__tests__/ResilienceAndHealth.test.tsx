import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Dashboard } from '../App';
import * as api from '../api';
import { checkHealth, scanProject, ApiError, safeFetch } from '../api';

describe('Frontend Resilience and Backend Health Monitoring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('api.ts Resilience & Timeout Handling', () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
      globalThis.fetch = originalFetch;
    });

    it('throws ApiError with isOffline=true when fetch fails with network error', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

      await expect(checkHealth(1000)).rejects.toThrow(ApiError);
      try {
        await checkHealth(1000);
      } catch (err: any) {
        expect(err.isOffline).toBe(true);
        expect(err.message).toContain('Backend scanner is unavailable');
      }
    });

    it('throws ApiError with isTimeout=true when request times out', async () => {
      // Mock fetch that hangs until aborted
      globalThis.fetch = vi.fn().mockImplementation((_url, options) => {
        return new Promise((_, reject) => {
          if (options?.signal) {
            options.signal.addEventListener('abort', () => {
              const abortErr = new Error('The operation was aborted');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          }
        });
      });

      await expect(safeFetch('http://127.0.0.1:8000/api/test', {}, 50)).rejects.toThrow(ApiError);
      try {
        await safeFetch('http://127.0.0.1:8000/api/test', {}, 50);
      } catch (err: any) {
        expect(err.isTimeout).toBe(true);
        expect(err.message).toContain('Request timed out');
      }
    });

    it('throws ApiError with isCancelled=true when caller intentionally aborts the request', async () => {
      const userController = new AbortController();
      globalThis.fetch = vi.fn().mockImplementation((_url, options) => {
        return new Promise((_, reject) => {
          if (options?.signal) {
            options.signal.addEventListener('abort', () => {
              const abortErr = new Error('The operation was aborted');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          }
        });
      });

      // User aborts quickly (well before 5000ms timeout)
      setTimeout(() => userController.abort(), 20);

      try {
        await safeFetch('http://127.0.0.1:8000/api/test', { signal: userController.signal }, 5000);
        expect.unreachable('Should have thrown ApiError');
      } catch (err: any) {
        expect(err).toBeInstanceOf(ApiError);
        expect(err.isCancelled).toBe(true);
        expect(err.isTimeout).toBeFalsy();
        expect(err.message).toBe('Request was cancelled.');
      }
    });

    it('handles malformed / non-JSON responses safely without crashing', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.reject(new SyntaxError('Unexpected token < in JSON at position 0')),
      });

      await expect(scanProject('/some/path')).rejects.toThrow(
        'Invalid response received from backend: malformed or empty JSON payload.'
      );
    });

    it('safely extracts error detail from failed response', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: () => Promise.resolve({ detail: 'Project path outside allowed roots' }),
      });

      await expect(scanProject('/forbidden/path')).rejects.toThrow('Project path outside allowed roots');
    });

    it('falls back to default error message if error body is not JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: () => Promise.reject(new Error('not json')),
      });

      await expect(scanProject('/some/path')).rejects.toThrow('Scan failed (502)');
    });
  });

  describe('Dashboard Health Monitoring & Loading Recovery', () => {
    it('displays Connected status when health check succeeds on init', async () => {
      vi.spyOn(api, 'checkHealth').mockResolvedValue({ status: 'ok', service: 'ghostflow-local-scanner' });
      vi.spyOn(api, 'listScanHistory').mockResolvedValue([]);

      render(<Dashboard onBack={vi.fn()} />);

      await waitFor(() => {
        expect(screen.getByTestId('backend-health-pill')).toHaveTextContent('Backend: Connected');
      });
      expect(screen.getByTestId('backend-health-pill')).toHaveClass('connected');
    });

    it('displays Disconnected status and Retry button when health check fails on init', async () => {
      vi.spyOn(api, 'checkHealth').mockRejectedValue(new Error('Connection refused'));
      vi.spyOn(api, 'listScanHistory').mockResolvedValue([]);

      render(<Dashboard onBack={vi.fn()} />);

      await waitFor(() => {
        expect(screen.getByTestId('backend-health-pill')).toHaveTextContent('Backend: Disconnected');
      });
      expect(screen.getByTestId('backend-health-pill')).toHaveClass('disconnected');
      expect(screen.getByRole('button', { name: /retry backend connection/i })).toBeInTheDocument();
    });

    it('recovers to Connected when Retry button is clicked after backend becomes available', async () => {
      const healthMock = vi.spyOn(api, 'checkHealth');
      healthMock.mockRejectedValueOnce(new Error('Connection refused'));
      vi.spyOn(api, 'listScanHistory').mockResolvedValue([]);

      render(<Dashboard onBack={vi.fn()} />);

      await waitFor(() => {
        expect(screen.getByTestId('backend-health-pill')).toHaveTextContent('Backend: Disconnected');
      });

      // Now simulate backend recovering
      healthMock.mockResolvedValueOnce({ status: 'ok', service: 'ghostflow-local-scanner' });

      const retryBtn = screen.getByRole('button', { name: /retry backend connection/i });
      fireEvent.click(retryBtn);

      await waitFor(() => {
        expect(screen.getByTestId('backend-health-pill')).toHaveTextContent('Backend: Connected');
      });
      expect(screen.getByTestId('backend-health-pill')).toHaveClass('connected');
    });

    it('does not block dashboard interaction when backend is offline and recovers loading state on scan error', async () => {
      vi.spyOn(api, 'checkHealth').mockRejectedValue(new Error('Connection refused'));
      vi.spyOn(api, 'listScanHistory').mockResolvedValue([]);
      vi.spyOn(api, 'scanProject').mockRejectedValue(new Error('Backend scanner is unavailable'));

      render(<Dashboard onBack={vi.fn()} />);

      // Dashboard is not blocked: project path input is interactive
      const input = screen.getByLabelText('Project path') as HTMLInputElement;
      expect(input).toBeEnabled();
      fireEvent.change(input, { target: { value: '/my/test/project' } });
      expect(input.value).toBe('/my/test/project');

      // Attempt scan
      const scanBtn = screen.getByRole('button', { name: /run scan/i });
      fireEvent.click(scanBtn);

      // Loading spinner appears briefly then recovers on failure (no infinite spinner)
      await waitFor(() => {
        expect(screen.getByText(/Backend scanner is unavailable/i)).toBeInTheDocument();
      });

      // Button is no longer in loading state
      expect(screen.getByRole('button', { name: /run scan/i })).toBeEnabled();
      expect(screen.queryByText(/Scanning…/i)).not.toBeInTheDocument();
    });

    it('does not leak or throw errors if component unmounts while health check is in-flight', async () => {
      let resolveHealth: (value: any) => void;
      const healthPromise = new Promise((resolve) => {
        resolveHealth = resolve;
      });
      vi.spyOn(api, 'checkHealth').mockReturnValue(healthPromise as any);
      vi.spyOn(api, 'listScanHistory').mockResolvedValue([]);

      const { unmount } = render(<Dashboard onBack={vi.fn()} />);

      // Unmount before health check resolves
      unmount();

      // Now resolve health check: unmount guard prevents state updates on unmounted component
      resolveHealth!({ status: 'ok', service: 'ghostflow-local-scanner' });
    });
  });
});
