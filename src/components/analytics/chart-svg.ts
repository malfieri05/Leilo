/** Map an SVG viewBox point to viewport coordinates. */
export function svgToClient(svg: SVGSVGElement | null, x: number, y: number): { x: number; y: number } | null {
  if (!svg) return null;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const point = svg.createSVGPoint();
  point.x = x;
  point.y = y;
  const mapped = point.matrixTransform(ctm);
  return { x: mapped.x, y: mapped.y };
}