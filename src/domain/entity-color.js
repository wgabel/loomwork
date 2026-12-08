/** Optional user-defined identity color. Null/absence uses inherited/default presentation color. */
export function validateEntityColor(color){
  if(color!==undefined&&color!==null&&(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color)))throw new Error('Color must be a six-digit hex color or null');
  return color==null?undefined:color.toLowerCase();
}
export function colorProperty(color){
  const value=validateEntityColor(color);return value===undefined?{}:{color:value};
}
