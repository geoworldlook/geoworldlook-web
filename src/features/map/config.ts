
export const MAP_CONFIG = {
  style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  center: [6.0, 46.5] as [number, number],
  zoom: 4.5,
  minZoom: 1,          // low enough for fitBounds to show all points (e.g. France to Lapland in a 360 px card)
  maxZoom: 16,
};
