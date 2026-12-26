import type { ConnectedSocialLink, SocialPlatformId } from '../types/captions';

const SOCIAL_LINKS_STORAGE_KEY = 'snapyflow_social_links_v1';

export interface SocialPlatformMeta {
  id: SocialPlatformId;
  label: string;
  placeholder: string;
  accent: string;
  uploadUrl: string;
  baseUrl: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  {
    id: 'youtube',
    label: 'YouTube',
    placeholder: '@channel or URL',
    accent: '#FF0000',
    uploadUrl: 'https://studio.youtube.com/channel/UC/videos/upload',
    baseUrl: 'https://www.youtube.com/',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    placeholder: '@username or URL',
    accent: '#E1306C',
    uploadUrl: 'https://www.instagram.com/',
    baseUrl: 'https://www.instagram.com/',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    placeholder: '@username or URL',
    accent: '#111827',
    uploadUrl: 'https://www.tiktok.com/creator-center/upload',
    baseUrl: 'https://www.tiktok.com/',
  },
  {
    id: 'x',
    label: 'X (Twitter)',
    placeholder: '@handle or URL',
    accent: '#1D9BF0',
    uploadUrl: 'https://x.com/compose/post',
    baseUrl: 'https://x.com/',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    placeholder: 'page name or URL',
    accent: '#1877F2',
    uploadUrl: 'https://www.facebook.com/reels/create/',
    baseUrl: 'https://www.facebook.com/',
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    placeholder: 'profile or URL',
    accent: '#0A66C2',
    uploadUrl: 'https://www.linkedin.com/feed/',
    baseUrl: 'https://www.linkedin.com/in/',
  },
  {
    id: 'threads',
    label: 'Threads',
    placeholder: '@username or URL',
    accent: '#111827',
    uploadUrl: 'https://www.threads.net/',
    baseUrl: 'https://www.threads.net/',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    placeholder: 'channel link or number',
    accent: '#25D366',
    uploadUrl: 'https://web.whatsapp.com/',
    baseUrl: 'https://wa.me/',
  },
  {
    id: 'telegram',
    label: 'Telegram',
    placeholder: '@channel or URL',
    accent: '#229ED9',
    uploadUrl: 'https://web.telegram.org/',
    baseUrl: 'https://t.me/',
  },
  {
    id: 'pinterest',
    label: 'Pinterest',
    placeholder: 'username or URL',
    accent: '#E60023',
    uploadUrl: 'https://www.pinterest.com/pin-creation-tool/',
    baseUrl: 'https://www.pinterest.com/',
  },
];

export function normalizeSocialInput(
  platformId: SocialPlatformId,
  rawInput: string,
): { handle: string; url: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const meta = SOCIAL_PLATFORMS.find((p) => p.id === platformId);
  if (!meta) return null;

  // Accept full https:// or http:// URLs safely
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, '');
      const displayHandle = cleanPath ? cleanPath.split('/').pop() || parsed.hostname : parsed.hostname;
      return { handle: displayHandle, url: parsed.toString() };
    } catch {
      return null;
    }
  }

  // Handle domain without protocol (e.g. youtube.com/@name)
  if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(trimmed)) {
    try {
      const parsed = new URL(`https://${trimmed}`);
      const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, '');
      return { handle: cleanPath || parsed.hostname, url: parsed.toString() };
    } catch {
      return null;
    }
  }

  const clean = trimmed.replace(/^@+/, '').replace(/\s+/g, '');
  if (!clean) return null;

  switch (platformId) {
    case 'youtube':
      return { handle: `@${clean}`, url: `https://www.youtube.com/@${encodeURIComponent(clean)}` };
    case 'tiktok':
      return { handle: `@${clean}`, url: `https://www.tiktok.com/@${encodeURIComponent(clean)}` };
    case 'threads':
      return { handle: `@${clean}`, url: `https://www.threads.net/@${encodeURIComponent(clean)}` };
    case 'instagram':
      return { handle: `@${clean}`, url: `https://www.instagram.com/${encodeURIComponent(clean)}/` };
    case 'x':
      return { handle: `@${clean}`, url: `https://x.com/${encodeURIComponent(clean)}` };
    case 'telegram':
      return { handle: `@${clean}`, url: `https://t.me/${encodeURIComponent(clean)}` };
    case 'whatsapp': {
      const digits = clean.replace(/[^\d+]/g, '');
      if (digits.length >= 6) {
        return { handle: digits, url: `https://wa.me/${digits.replace(/^\+/, '')}` };
      }
      return { handle: clean, url: meta.uploadUrl };
    }
    default:
      return { handle: clean, url: `${meta.baseUrl}${encodeURIComponent(clean)}` };
  }
}

export function loadConnectedSocialLinks(): ConnectedSocialLink[] {
  try {
    const raw = localStorage.getItem(SOCIAL_LINKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ConnectedSocialLink =>
        item &&
        typeof item.platformId === 'string' &&
        typeof item.url === 'string' &&
        /^https?:\/\//i.test(item.url),
    );
  } catch {
    return [];
  }
}

export function saveConnectedSocialLink(
  platformId: SocialPlatformId,
  rawInput: string,
): ConnectedSocialLink[] {
  const normalized = normalizeSocialInput(platformId, rawInput);
  if (!normalized) return loadConnectedSocialLinks();
  const existing = loadConnectedSocialLinks().filter((item) => item.platformId !== platformId);
  const entry: ConnectedSocialLink = {
    platformId,
    handle: normalized.handle,
    url: normalized.url,
    updatedAt: new Date().toISOString(),
  };
  const next = [entry, ...existing];
  try {
    localStorage.setItem(SOCIAL_LINKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function removeConnectedSocialLink(platformId: SocialPlatformId): ConnectedSocialLink[] {
  const next = loadConnectedSocialLinks().filter((item) => item.platformId !== platformId);
  try {
    localStorage.setItem(SOCIAL_LINKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
