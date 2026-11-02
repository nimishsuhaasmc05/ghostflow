import { useState } from 'react';
import { Activity, TrendingUp, TrendingDown, Clock, ShieldCheck, ChevronRight } from 'lucide-react';
import type { ScanHistorySummary } from '../types';

interface Props {
  historyList: ScanHistorySummary[];
  onSelectScan?: (scanId: string) => void;
  onCompareScans?: (olderId: string, newerId: string) => void;
}

export function HealthTimeline({ historyList, onSelectScan, onCompareScans }: Props) {
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);

  if (!historyList || historyList.length === 0) {
    return (
      <div className="health-timeline-empty">
        <Activity size={28} className="timeline-empty-icon" />
        <h4>No Historical Scans Yet</h4>
        <p>Run your first scan to begin tracking your project reliability and contract health over time.</p>
      </div>
    );
  }

  // Calculate health score: 100 - (high * 15 + med * 5 + low * 1), bounded [0, 100]
  const calculateHealthScore = (high: number, med: number, low: number): number => {
    const penalty = high * 15 + med * 5 + low * 1;
    return Math.max(0, Math.min(100, 100 - penalty));
  };

  return (
    <div className="health-timeline-container" aria-label="Project Reliability and Health Timeline">
      <div className="timeline-header">
        <div className="timeline-header-left">
          <Activity size={18} className="timeline-icon" />
          <div>
            <h3>Project Health Timeline</h3>
            <span className="timeline-subtitle">Defect trend and reliability trajectory across scans</span>
          </div>
        </div>
        <div className="timeline-summary-pill">
          <span>{historyList.length} Historical Snapshots</span>
        </div>
      </div>

      <div className="timeline-track">
        {historyList.map((item, index) => {
          const high = item.high_count || 0;
          const med = item.medium_count || 0;
          const low = item.low_count || 0;
          const healthScore = calculateHealthScore(high, med, low);
          const isLatest = index === 0;

          // Compute delta from previous scan in history (next element in list)
          const prev = historyList[index + 1];
          let trend: 'improved' | 'worsened' | 'stable' = 'stable';
          if (prev) {
            const prevScore = calculateHealthScore(prev.high_count || 0, prev.medium_count || 0, prev.low_count || 0);
            if (healthScore > prevScore) trend = 'improved';
            else if (healthScore < prevScore) trend = 'worsened';
          }

          const scoreColor = healthScore >= 85 ? '#4ade80' : healthScore >= 60 ? '#fbbf24' : '#f87171';

          return (
            <div
              key={item.scan_id}
              className={`timeline-card ${selectedScanId === item.scan_id ? 'active' : ''} ${isLatest ? 'card-latest' : ''}`}
              onClick={() => {
                setSelectedScanId(item.scan_id);
                if (onSelectScan) onSelectScan(item.scan_id);
              }}
            >
              <div className="timeline-card-top">
                <div className="timeline-time">
                  <Clock size={12} />
                  <span>{new Date(item.timestamp).toLocaleDateString()} {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                {isLatest && <span className="latest-badge">LATEST</span>}
              </div>

              <div className="timeline-score-row">
                <div className="score-circle" style={{ borderColor: scoreColor }}>
                  <span className="score-number" style={{ color: scoreColor }}>{healthScore}</span>
                  <span className="score-label">HEALTH</span>
                </div>
                <div className="score-trend-info">
                  <div className="trend-badge">
                    {trend === 'improved' && (
                      <span className="trend-up"><TrendingUp size={12} /> Quality Improved</span>
                    )}
                    {trend === 'worsened' && (
                      <span className="trend-down"><TrendingDown size={12} /> Regression</span>
                    )}
                    {trend === 'stable' && (
                      <span className="trend-stable"><ShieldCheck size={12} /> Stable</span>
                    )}
                  </div>
                  <span className="timeline-project-name">{item.project_path?.split(/[\\/]/).filter(Boolean).pop() || 'Project'}</span>
                </div>
              </div>

              <div className="timeline-severity-bars">
                <div className="sev-chip sev-chip-high" title={`${high} High Severity`}>
                  <span className="dot dot-high" /> {high} High
                </div>
                <div className="sev-chip sev-chip-med" title={`${med} Medium Severity`}>
                  <span className="dot dot-med" /> {med} Med
                </div>
                <div className="sev-chip sev-chip-low" title={`${low} Low Severity`}>
                  <span className="dot dot-low" /> {low} Low
                </div>
              </div>

              {prev && onCompareScans && (
                <button
                  type="button"
                  className="btn-timeline-compare"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCompareScans(prev.scan_id, item.scan_id);
                  }}
                  title="Compare with previous scan"
                >
                  <span>Compare with previous</span>
                  <ChevronRight size={13} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
