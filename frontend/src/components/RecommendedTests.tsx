import { useState } from 'react';
import { Terminal, Copy, Check, AlertCircle } from 'lucide-react';

interface Props {
  suggestedTests: string[];
  changedFilesCount?: number;
  className?: string;
}

export function RecommendedTests({ suggestedTests, changedFilesCount = 0, className = '' }: Props) {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  if (!suggestedTests || suggestedTests.length === 0) {
    return null;
  }

  const handleCopyOne = (cmd: string, idx: number) => {
    navigator.clipboard.writeText(cmd);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleCopyAll = () => {
    navigator.clipboard.writeText(suggestedTests.join(' && '));
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  return (
    <div className={`recommended-tests-card ${className}`}>
      <div className="recommended-tests-header">
        <div className="recommended-tests-left">
          <Terminal size={18} className="rec-tests-icon" />
          <div>
            <h4>Recommended Test Selection</h4>
            <p className="rec-tests-subtitle">
              Targeted test suites to verify {changedFilesCount > 0 ? `${changedFilesCount} modified file${changedFilesCount > 1 ? 's' : ''}` : 'recently modified contracts'} ({suggestedTests.length} suite{suggestedTests.length > 1 ? 's' : ''})
            </p>
          </div>
        </div>
        <button type="button" className="btn-copy-all-tests" onClick={handleCopyAll} title="Copy all test commands">
          {copiedAll ? <Check size={13} className="copied-icon" /> : <Copy size={13} />}
          <span>{copiedAll ? 'Copied All' : 'Copy All Commands'}</span>
        </button>
      </div>

      <div className="recommended-tests-list">
        {suggestedTests.map((testCmd, idx) => (
          <div key={idx} className="test-cmd-row">
            <div className="test-cmd-code">
              <span className="test-cmd-prefix">$</span>
              <code>{testCmd}</code>
            </div>
            <button
              type="button"
              className="btn-copy-test-cmd"
              onClick={() => handleCopyOne(testCmd, idx)}
              title="Copy command"
              aria-label={`Copy command ${testCmd}`}
            >
              {copiedIndex === idx ? <Check size={13} className="copied-icon" /> : <Copy size={13} />}
            </button>
          </div>
        ))}
      </div>
      <div className="recommended-tests-footer">
        <AlertCircle size={13} />
        <span>Running targeted test suites verifies contract integrity before pushing PRs or running full CI suites.</span>
      </div>
    </div>
  );
}
