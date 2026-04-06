import type { AssemblyPhase } from '../../../types';

interface MasterSauceTimerRingProps {
  elapsed: number;
  total: number;
  phases: AssemblyPhase[];
}

export function MasterSauceTimerRing({
  elapsed,
  total,
  phases,
}: MasterSauceTimerRingProps) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (elapsed / total) * circumference;
  const phase = phases.find((item) => elapsed >= item.startSec && elapsed < item.endSec) || phases[phases.length - 1];
  const remaining = total - elapsed;

  return (
    <svg width="140" height="140" viewBox="0 0 140 140">
      <circle cx="70" cy="70" r={radius} fill="none" stroke="#f0f0f0" strokeWidth="10" />
      <circle
        cx="70"
        cy="70"
        r={radius}
        fill="none"
        stroke={elapsed >= total ? '#ef4444' : '#2D5A27'}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 70 70)"
        style={{ transition: 'stroke-dashoffset 0.5s ease' }}
      />
      <text x="70" y="63" textAnchor="middle" fill="#1c1917" fontSize="22" fontWeight="900">
        {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
      </text>
      <text x="70" y="81" textAnchor="middle" fill="#78716c" fontSize="10" fontWeight="700">
        Phase {phase.phase}/{phases.length}
      </text>
    </svg>
  );
}