const YT_API = 'https://www.googleapis.com/youtube/v3';

export interface VideoResult {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  durationSec: number;
}

export function formatDuration(seconds: number) {
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

function parseIsoDuration(value: string) {
  const match = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(value);
  if (!match) return 0;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

export async function searchVideos(query: string): Promise<VideoResult[]> {
  const key = import.meta.env.VITE_YOUTUBE_API_KEY;
  if (!key) {
    throw new Error('Add VITE_YOUTUBE_API_KEY to apps/web/.env');
  }

  const searchUrl = new URL(`${YT_API}/search`);
  searchUrl.searchParams.set('key', key);
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('maxResults', '15');
  // Ask for karaoke tracks, but do not say it twice when the guest typed it.
  const words = query.trim();
  const text = /karaoke/i.test(words) ? words : `${words} karaoke`;
  searchUrl.searchParams.set('q', text);
  // Only videos that the owner allows on other websites.
  searchUrl.searchParams.set('videoEmbeddable', 'true');
  searchUrl.searchParams.set('videoSyndicated', 'true');

  const searchResp = await fetch(searchUrl.toString());
  if (!searchResp.ok) {
    throw new Error('YouTube search failed. Check the API key.');
  }
  const searchJson = await searchResp.json();
  const ids = (searchJson.items ?? [])
    .map((item: any) => item.id?.videoId)
    .filter(Boolean) as string[];

  if (ids.length === 0) return [];

  const videosUrl = new URL(`${YT_API}/videos`);
  videosUrl.searchParams.set('key', key);
  videosUrl.searchParams.set('part', 'snippet,contentDetails');
  videosUrl.searchParams.set('id', ids.join(','));

  const videosResp = await fetch(videosUrl.toString());
  if (!videosResp.ok) {
    throw new Error('YouTube video lookup failed.');
  }
  const videosJson = await videosResp.json();

  return (videosJson.items ?? []).map((item: any) => ({
    videoId: item.id,
    title: item.snippet?.title ?? 'Untitled',
    channelTitle: item.snippet?.channelTitle ?? '',
    thumbnail: item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.default?.url ?? '',
    durationSec: parseIsoDuration(item.contentDetails?.duration ?? 'PT0S')
  }));
}
