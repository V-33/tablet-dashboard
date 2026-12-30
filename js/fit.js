// The layout needs 1180 by 740. In a smaller landscape window everything shrinks together, so nothing is cut off.
export const fitScale = (w, h) => (h >= w ? 1 : Math.max(0.5, Math.min(1, w / 1180, h / 740)));
export function keepFitted(app) {
  const typing = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
  let width = 0;
  const fit = () => {
    if (typing() && innerWidth === width) return; // the on-screen keyboard must not shrink the page
    width = innerWidth;
    const z = fitScale(innerWidth, innerHeight), small = z < 1;
    app.style.zoom = small ? z : ''; app.style.width = small ? `${innerWidth / z}px` : ''; app.style.height = small ? `${innerHeight / z}px` : '';
    if (innerHeight < innerWidth) scrollTo(0, 0);
  };
  addEventListener('resize', fit); addEventListener('focusout', () => setTimeout(fit, 300)); fit();
}
