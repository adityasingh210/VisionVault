export function getThumbnailUrl(url?: string) {
  if (!url) return ''

  return url.replace(
    '/upload/',
    '/upload/w_300,h_300,c_fill,q_auto,f_auto/'
  )
}

/** Same photo, scaled down (aspect ratio kept). Non-Cloudinary URLs are returned as-is. */
export function getScaledUrl(url: string | undefined, width = 800) {
  if (!url) return ''
  return url.replace('/upload/', `/upload/w_${width},c_limit,q_auto,f_auto/`)
}
