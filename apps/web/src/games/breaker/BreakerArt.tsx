import { useId } from 'react';
import type { BreakerBoost } from '@deshi/game';

const letters: Record<string, string[]> = {
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
};
function pixelText(text: string) {
  return [...text].flatMap((letter, index) => (letters[letter] ?? []).flatMap((row, y) => [...row].flatMap((pixel, x) => pixel === '1' ? [`M${index * 6 + x} ${y}h1v1h-1Z`] : []))).join('');
}
const brickWord = pixelText('BRICK');
const breakerWord = pixelText('BREAKER');

export function BreakerWordmark({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="-1 -1 44 19" fill="none" aria-hidden="true" shapeRendering="crispEdges">
    <g transform="translate(2 0) scale(1.24 1)"><path d={brickWord} fill="#060615" transform="translate(.55 1)" /><path d={brickWord} fill="#236582" transform="translate(.2 .5)" /><path d={brickWord} fill="#68f4ff" /></g>
    <g transform="translate(0 9)"><path d={breakerWord} fill="#060615" transform="translate(.7 1)" /><path d={breakerWord} fill="#ac6a49" transform="translate(.25 .5)" /><path d={breakerWord} fill="#ffda68" /></g>
    <path d="M39 0h2v2h-2ZM41 3h1v1h-1ZM0 5h1v1H0Z" fill="#ff638d" />
  </svg>;
}

export function BreakerBoostIcon({ boost, size = 24, className = '' }: { boost: BreakerBoost; size?: number; className?: string }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" shapeRendering="crispEdges">
    {boost === 'multiball' && <><path d="M10 2h4v2h2v4h-2v2h-4V8H8V4h2ZM4 13h4v2h2v4H8v2H4v-2H2v-4h2ZM16 13h4v2h2v4h-2v2h-4v-2h-2v-4h2Z" /><path d="M11 12h2v3h-2Z" opacity=".45" /></>}
    {boost === 'twin' && <><path d="M3 5h15v2h2v4h-2v2H3v-2H1V7h2ZM6 15h15v2h2v4h-2v2H6v-2H4v-4h2Z" /><path d="M4 7h12v2H4ZM7 17h12v2H7Z" fill="#0b0b20" opacity=".45" /></>}
    {boost === 'fireball' && <><path d="M15 1v5h4v4h3v8h-3v4H9v-2H5v-4H2v-5h4V7h3V3h3V1ZM6 2h3v3H6ZM1 6h3v3H1Z" /><path d="M12 10h5v3h2v4h-3v2h-5v-3H9v-3h3Z" fill="#0b0b20" opacity=".45" /></>}
    {boost === 'wide' && <><path d="M2 13h20v7H2ZM1 5l4-4v3h5v3H5v3ZM23 5l-4-4v3h-5v3h5v3Z" /><path d="M5 15h14v2H5Z" fill="#0b0b20" opacity=".45" /></>}
  </svg>;
}

const starPoints = [[36,88],[87,292],[122,29],[151,375],[214,69],[265,337],[301,32],[353,379],[399,64],[482,339],[516,38],[573,283],[609,95],[55,370],[600,379],[547,167],[42,203],[319,263],[189,261],[449,364]];
const brickRows = ['11111111', '11111111', '11110111', '11100110', '11000011'];
const brickColors = ['#ff638d', '#ffda68', '#ad94ff', '#68f4ff', '#58b8dc'];

export function BreakerShowcase({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  const id = useId().replace(/:/g, '');
  return <svg className={`bb-showcase${compact ? ' bb-showcase--compact' : ''} ${className}`} viewBox="0 0 640 420" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id={`${id}-glow`}><stop stopColor="#4d46c5" stopOpacity=".26" /><stop offset="1" stopColor="#4d46c5" stopOpacity="0" /></radialGradient>
      <linearGradient id={`${id}-trail`} x1="-145" x2="4" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#ff638d" stopOpacity="0" /><stop offset=".42" stopColor="#ff638d" /><stop offset="1" stopColor="#ffda68" /></linearGradient>
      <linearGradient id={`${id}-paddle`} x1="0" y1="0" x2="0" y2="22" gradientUnits="userSpaceOnUse"><stop stopColor="#b9fcff" /><stop offset=".32" stopColor="#68f4ff" /><stop offset="1" stopColor="#3597bc" /></linearGradient>
    </defs>
    <ellipse cx="320" cy="204" rx="315" ry="209" fill={`url(#${id}-glow)`} />
    <g fill="#ad94ff">{starPoints.map(([x,y], i) => <path key={i} d={`M${x} ${y}h${i % 4 === 0 ? 3 : 2}v${i % 4 === 0 ? 3 : 2}h-${i % 4 === 0 ? 3 : 2}Z`} opacity={i % 3 === 0 ? '.6' : '.26'} />)}</g>
    <path d="M63 309h36m-18-18v36M535 309h16m-8-8v16M471 46h16m-8-8v16" stroke="#ad94ff" strokeWidth="2" opacity=".55" />
    <g transform="translate(83 61) rotate(-7 236 105)">
      {brickRows.flatMap((row, y) => [...row].map((brick, x) => brick === '1' && <g key={`${x}-${y}`} transform={`translate(${x * 59} ${y * 30})`}>
        <path d="M3 4h47l4 4v17l-4 4H3l-3-4V8Z" fill="#050615" opacity=".7" />
        <path d="M3 0h47l4 4v16l-4 4H3l-3-4V4Z" fill={brickColors[y]} />
        <path d="M5 3h43v3H5Z" fill="#fff" opacity=".37" />
        <path d="M5 20h43v4H5Z" fill="#0b0b20" opacity=".25" />
      </g>))}
      <path d="M244 66h11v6h-11ZM258 85h7v10h-7ZM277 107h9v5h-9ZM223 111h6v6h-6Z" fill="#ad94ff" />
      <path d="M246 99l-8 8m35-33 6-7m-7 41 8 9" stroke="#fff1ba" strokeWidth="3" />
    </g>
    <path d="m241 343 80-74" stroke="#68f4ff" strokeWidth="2" strokeDasharray="3 10" opacity=".24" />
    <g className="bb-art-fireball" transform="translate(392 237) rotate(-46)">
      <path d="M-151-8h27v-8h29v-7h43v-8h39v9H8v11h12v21H8v12h-24v9h-37v-8h-43v-7h-28v-8h-27Z" fill={`url(#${id}-trail)`} opacity=".9" />
      <path d="M-109-5h32v-7h36v-7h34v8H7v22H-7v8h-34v-7h-36V5h-32Z" fill="#ffda68" />
      <path d="M-18-15H9v7h8V8H9v7h-27V8h-8V-8h8Z" fill="#fff5d8" />
      <path d="M-11-8H4V5h-15Z" fill="#fff" />
      <path d="M-128-29h17v5h-17ZM-82 29h20v5h-20ZM-174 1h15v5h-15Z" fill="#ff638d" opacity=".8" />
    </g>
    <g transform="translate(171 346) rotate(-7 76 11)">
      <path d="M6 6h141l6 5v18l-6 5H6l-6-5V11Z" fill="#050615" opacity=".7" />
      <path d="M6 0h141l6 5v17l-6 5H6l-6-5V5Z" fill={`url(#${id}-paddle)`} />
      <path d="M12 4h129v3H12Z" fill="#e6ffff" />
      <path d="M13 8v10m127-10v10" stroke="#287ca8" strokeWidth="3" />
      <path d="M64 11h25v4H64Z" fill="#2484ad" />
    </g>
    <g transform="translate(493 242) rotate(10)">
      <path d="M4 4h30v30H4Z" fill="#050615" />
      <path d="M4 0h26l4 4v26l-4 4H4l-4-4V4Z" fill="#2a2249" stroke="#ad94ff" strokeWidth="2" />
      <path d="M12 6h10v3h3v7h-3v3H12v-3H9V9h3ZM6 22h7v3h3v6H9v-3H6ZM23 23h5v5h-5Z" fill="#ad94ff" />
    </g>
    <path d="M350 368h35m-24 8h58M111 248h20m-29 8h41" stroke="#68f4ff" opacity=".13" strokeWidth="2" />
  </svg>;
}
