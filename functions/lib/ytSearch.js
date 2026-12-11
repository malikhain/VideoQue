"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ytSearch = void 0;
const https_1 = require("firebase-functions/v2/https");
const https_2 = require("firebase-functions/v2/https");
const youtube_1 = require("./youtube");
const YT_API = 'https://www.googleapis.com/youtube/v3';
function withKaraokeBias(q) {
    const trimmed = q.trim();
    if (!trimmed)
        return 'karaoke';
    return `${trimmed} karaoke OR videoke`;
}
exports.ytSearch = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    try {
        const apiKey = process.env.YOUTUBE_API_KEY;
        if (!apiKey) {
            throw new https_2.HttpsError('failed-precondition', 'Missing YOUTUBE_API_KEY');
        }
        const query = typeof req.query.q === 'string' ? req.query.q : '';
        const searchQuery = withKaraokeBias(query);
        const searchUrl = new URL(`${YT_API}/search`);
        searchUrl.searchParams.set('key', apiKey);
        searchUrl.searchParams.set('part', 'snippet');
        searchUrl.searchParams.set('type', 'video');
        searchUrl.searchParams.set('maxResults', '15');
        searchUrl.searchParams.set('q', searchQuery);
        const searchResp = await fetch(searchUrl.toString());
        const searchJson = await searchResp.json();
        if (!searchResp.ok) {
            throw new https_2.HttpsError('unknown', 'YouTube search failed', searchJson);
        }
        const ids = (searchJson.items ?? []).map((item) => item.id?.videoId).filter(Boolean);
        if (ids.length === 0) {
            res.json({ items: [] });
            return;
        }
        const videosUrl = new URL(`${YT_API}/videos`);
        videosUrl.searchParams.set('key', apiKey);
        videosUrl.searchParams.set('part', 'snippet,contentDetails');
        videosUrl.searchParams.set('id', ids.join(','));
        const videosResp = await fetch(videosUrl.toString());
        const videosJson = await videosResp.json();
        if (!videosResp.ok) {
            throw new https_2.HttpsError('unknown', 'YouTube videos lookup failed', videosJson);
        }
        const items = (videosJson.items ?? []).map((item) => {
            const durationSec = (0, youtube_1.parseIsoDuration)(item.contentDetails?.duration ?? 'PT0S');
            return {
                videoId: item.id,
                title: item.snippet?.title ?? 'Untitled',
                channelTitle: item.snippet?.channelTitle ?? '',
                thumbnail: item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.default?.url ?? '',
                durationSec
            };
        });
        res.json({ items });
    }
    catch (error) {
        if (error instanceof https_2.HttpsError) {
            res.status(400).json({ error: error.message, code: error.code });
            return;
        }
        res.status(500).json({ error: 'Unexpected error' });
    }
});
