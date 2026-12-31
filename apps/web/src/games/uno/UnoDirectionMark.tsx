export default function UnoDirectionMark({ direction }: { direction: 1 | -1 }) {
  return <svg className={`uno-direction-mark${direction === -1 ? ' is-reversed' : ''}`} viewBox="0 0 360 164" preserveAspectRatio="none" role="img" aria-label={`Play moves ${direction === 1 ? 'clockwise' : 'counterclockwise'}`}>
    <g key={direction} className="uno-direction-arrows">
      {[0, 180].map(angle => <g key={angle} transform={`rotate(${angle} 180 82)`}>
        <path d="M23 134Q-8 83 14 40L5 36 29 18 27 49 18 43Q-1 82 23 134Z" />
        <path d="M28 136L30 142 36 144 30 146 28 152 26 146 20 144 26 142Z" />
      </g>)}
    </g>
  </svg>;
}
