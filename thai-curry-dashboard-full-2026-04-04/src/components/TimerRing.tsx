interface TimerRingProps {
  seconds: number;
  maxSeconds?: number;
}

export function TimerRing({ seconds, maxSeconds = 300 }: TimerRingProps) {
  const progress = Math.min(Math.max(seconds / maxSeconds, 0), 1);
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const remainingSeconds = Math.max(0, maxSeconds - seconds);
  const minutes = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const secs = String(remainingSeconds % 60).padStart(2, '0');

  return (
    <div className="flex flex-col items-center gap-3">
      <svg width="140" height="140" viewBox="0 0 64 64" role="img" aria-label="Timer assembly phase">
        <circle cx="32" cy="32" r={radius} fill="none" stroke="#e5e7eb" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="#2D5A27"
          strokeWidth="6"
          strokeDasharray={circumference}
          strokeDashoffset={(1 - progress) * circumference}
          strokeLinecap="round"
          transform="rotate(-90 32 32)"
        />
        <text x="32" y="31" textAnchor="middle" fontSize="8" fontWeight="bold" fill="#64748b">
          เหลือเวลา
        </text>
        <text x="32" y="38" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#1f2937">
          {minutes}:{secs}
        </text>
      </svg>
      <div className="text-sm text-slate-500">สถานะปัจจุบัน: {seconds}/{maxSeconds} วินาที</div>
    </div>
  );
}
