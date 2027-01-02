// A kit scene for a wide band. The scenes are 960 by 480; a band is four times as wide as it is high, and cutting one out of
// a scene halved its sun and its clouds. Here the scene stays whole and its sky, hills and ground go on at both sides.
const W = 960, H = 480

/** The scene as wide as the band it fills (ratio: width by height). One that is not wider than the scene keeps it as it is. */
export function panorama(svg, ratio) {
  const side = Math.round((H * ratio - W) / 2)
  if (!(side > 0) || !svg.includes(`viewBox="0 0 ${W} ${H}"`)) return svg
  const left = -side, right = W + side, near = Math.round(side * 0.35), far = Math.round(side * 0.7)
  return svg
    .replace(`viewBox="0 0 ${W} ${H}"`, `viewBox="${left} 0 ${W + 2 * side} ${H}"`)
    .replace(/(<rect x=")0(" y="[\d.]+" width=")960"/g, `$1${left}$2${W + 2 * side}"`)
    // a wall across the whole scene (team-meeting) goes on to both sides, with its window where it was
    .replace(/M0 0H960V480H0Z/g, `M${left} 0H${right}V480H${left}Z`)
    // what reaches the left edge begins further out, and what reaches the right one ends there
    .replace(/M0 ([\d.]+)C/g, (_, y) => `M${left} ${y}C${-far} ${y - 26} ${-near} ${y - 30} 0 ${y}C`)
    .replace(/ 960 ([\d.]+)V480/g, (_, y) => ` 960 ${y}C${W + near} ${y - 20} ${W + far} ${+y + 14} ${right} ${y}V480`)
    .replace(/V480H0Z/g, `V480H${left}Z`)
}
