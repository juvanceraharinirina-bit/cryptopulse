export function sanitizeHrefUrl(rawUrl: string | undefined | null): string {
  const cleaned = (rawUrl || '').trim();
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeMediaUrl(rawUrl: string | undefined | null): string {
  const cleaned = (rawUrl || '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('/src/assets/') || cleaned.startsWith('/assets/')) {
    return cleaned;
  }
  return sanitizeHrefUrl(cleaned);
}
