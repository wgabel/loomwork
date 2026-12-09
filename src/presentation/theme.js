/** Read the browser's semantic theme once at composition time, never per frame. */
export function readCanvasTheme(root){
  const style=getComputedStyle(root);
  const read=name=>style.getPropertyValue(name).trim();
  return Object.freeze({
    background:read('--surface-canvas'),edge:read('--canvas-edge'),row:read('--canvas-row'),
    label:read('--canvas-label'),muted:read('--text-secondary'),selection:read('--accent-selection'),
    symbol:read('--accent-ink'),font:'12px system-ui, sans-serif',identityFont:'14px system-ui, sans-serif',detailFont:'12px system-ui, sans-serif',symbolFont:'bold 11px system-ui'
  });
}
