import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DiffViewer } from '../App';

describe('DiffViewer Component', () => {
  it('renders unified diff lines with correct styling classes and target file', () => {
    const diff = [
      '--- frontend/src/api.ts',
      '+++ frontend/src/api.ts',
      '@@ -38,1 +38,1 @@',
      '-  const res = await fetch(`/api/users/${userId}`);',
      '+  const res = await fetch(`/api/users/${user_id}`);',
      '   return res.json();',
    ].join('\n');

    render(<DiffViewer diff={diff} file="frontend/src/api.ts" />);

    expect(screen.getByText('frontend/src/api.ts')).toBeInTheDocument();
    expect(screen.getByText('Unified diff (git format)')).toBeInTheDocument();

    const addLine = screen.getByText('+ const res = await fetch(`/api/users/${user_id}`);');
    expect(addLine).toBeInTheDocument();
    expect(addLine).toHaveClass('diff-line', 'add');

    const delLine = screen.getByText('- const res = await fetch(`/api/users/${userId}`);');
    expect(delLine).toBeInTheDocument();
    expect(delLine).toHaveClass('diff-line', 'del');

    const hunkLine = screen.getByText('@@ -38,1 +38,1 @@');
    expect(hunkLine).toBeInTheDocument();
    expect(hunkLine).toHaveClass('diff-line', 'hunk');
  });

  it('handles empty diff gracefully', () => {
    render(<DiffViewer diff="" file="empty.ts" />);
    expect(screen.getByText('empty.ts')).toBeInTheDocument();
  });
});
