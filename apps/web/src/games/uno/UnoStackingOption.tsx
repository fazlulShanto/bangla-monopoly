export default function UnoStackingOption({ enabled, disabled, onChange }: {
  enabled: boolean; disabled: boolean; onChange?: (enabled: boolean) => void;
}) {
  return <div className="uno-stacking-option">
    <div><strong>Stack +2 cards</strong><span>Play any color +2 to pass the total on.</span></div>
    {onChange ? <button type="button" role="switch" aria-checked={enabled} aria-label="Stack +2 cards"
      disabled={disabled} onClick={() => onChange(!enabled)}><span /></button>
      : <span>{enabled ? 'On' : 'Off'}</span>}
  </div>;
}
