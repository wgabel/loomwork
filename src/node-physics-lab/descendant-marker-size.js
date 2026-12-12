/** Experimental structural size. Counts the entire branch, not its visible
 * membership. Smoothly compress large subtrees without a hard plateau.
 * The same curve is used for every root/branch/leaf at every depth.
 */
export function descendantMarkerSize(descendants){
 const radius=12+52*(1-1/Math.cbrt(1+descendants));
 return {radius,markerCap:radius*1.3};
}
