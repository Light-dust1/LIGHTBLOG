export function pickWallpaperPosterImage(wallpaper) {
  if (!wallpaper) return "";
  return wallpaper.previewUrl || wallpaper.url || "";
}
