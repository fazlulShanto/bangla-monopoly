import { UNO_COLORS, type UnoCard, type UnoColor } from '@deshi/game';
import { Modal } from '../../ui';
import { UnoCardFace } from './UnoCards';

export default function UnoColorPicker({ card, hand, disabled, onClose, onChoose }: {
  card: Extract<UnoCard, { color: 'wild' }>;
  hand: UnoCard[];
  disabled: boolean;
  onClose: () => void;
  onChoose: (color: UnoColor) => void;
}) {
  return <Modal title="Choose a color" onClose={onClose} className="uno-modal uno-color-modal">
    <span className="uno-wild-preview"><UnoCardFace card={card} /></span>
    <p>Playing {card.value === 'wild4' ? 'Wild +4' : 'Wild'}</p>
    <div className="uno-color-choices">
      {UNO_COLORS.map(color => {
        const count = hand.filter(item => item.color === color).length;
        return <button key={color} className={`uno-color-choice uno-color-${color}`} disabled={disabled} onClick={() => onChoose(color)}>
          <strong>{color}</strong>
          <span>{count} in hand</span>
        </button>;
      })}
    </div>
  </Modal>;
}
