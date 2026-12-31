import { useEffect, type CSSProperties } from 'react';
import { UnoCardBack, UnoCardFace } from './UnoCards';
import { CARD_FLIGHT_MS, DRAW_MS, type CardFlight, type DrawFlight } from './useUnoCardFlight';

type FlightStyle = CSSProperties & {
  '--flight-x': string;
  '--flight-y': string;
  '--flight-rotation': string;
  '--flight-scale': number;
};

export default function UnoCardFlight({ flight, onFinish }: { flight: CardFlight; onFinish: (id: number) => void }) {
  const style: FlightStyle = {
    left: flight.x - flight.width / 2,
    top: flight.y - flight.height / 2,
    width: flight.width,
    height: flight.height,
    animationDuration: `${CARD_FLIGHT_MS}ms`,
    '--flight-x': `${flight.origin.x - flight.x}px`,
    '--flight-y': `${flight.origin.y - flight.y}px`,
    '--flight-rotation': `${flight.origin.rotation}deg`,
    '--flight-scale': flight.origin.width / flight.width,
  };
  return <div className="uno-flying-card" style={style} aria-hidden="true" onAnimationEnd={(event) => {
    if (event.target === event.currentTarget) onFinish(flight.id);
  }}>
    <div className={flight.fromOpponent ? 'uno-flight-flip' : undefined}>
      {flight.fromOpponent && <UnoCardBack />}
      <UnoCardFace card={flight.card} />
    </div>
  </div>;
}

const RECEIPT_MS = 1650;

export function UnoDrawBadge({ draw }: { draw: DrawFlight }) {
  return <span className="uno-draw-badge" aria-hidden="true" style={{ animationDelay: `${draw.delay}ms`, animationDuration: `${RECEIPT_MS}ms` }}>+{draw.count}</span>;
}

export function UnoDrawFlight({ draw, onFinish }: { draw: DrawFlight; onFinish: (id: number) => void }) {
  const { origin, targets, id, delay } = draw;
  useEffect(() => {
    const timeout = window.setTimeout(() => onFinish(id), delay + RECEIPT_MS);
    return () => window.clearTimeout(timeout);
  }, [delay, id, onFinish]);

  return <>{targets.map((target, index) => {
    const style: FlightStyle = {
      left: origin.x - origin.width / 2, top: origin.y - origin.width * .735,
      width: origin.width, height: origin.width * 1.47,
      animationDuration: `${DRAW_MS}ms`,
      animationDelay: `${target.delay}ms`,
      '--flight-x': `${target.x - origin.x}px`,
      '--flight-y': `${target.y - origin.y}px`,
      '--flight-rotation': `${target.rotation}deg`,
      '--flight-scale': target.width / origin.width,
    };
    return <div key={index} className="uno-dealt-card" aria-hidden="true" style={style}><UnoCardBack /></div>;
  })}</>;
}
