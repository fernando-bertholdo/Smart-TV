// The stills a home peek card cycles through while a title stays focused. They come from the
// image providers the server already uses (TMDB, fanart), through the same /RemoteImages lookup the
// artwork picker uses. The server only answers with the list and the TV loads each picture
// straight from the provider, so nothing is stored or processed on the server. Only textless backdrops count, since a still with a title or a
// language on it reads as a poster, and the best voted ones go first: those are the publicity
// stills, the least likely to give away a late scene.

export const PEEK_STILLS_MAX = 5;
const CACHE_LIMIT = 200;

const cache = new Map();

// Episodes and seasons show their series' stills.
export const stillsTargetId = (item) => {
	if (!item || item._seerr || item._external) return null;
	if ((item.Type === 'Episode' || item.Type === 'Season') && item.SeriesId) return item.SeriesId;
	if (item.Type === 'Movie' || item.Type === 'Series') return item.Id || null;
	return null;
};

export const pickTextlessStills = (images, max = PEEK_STILLS_MAX) => {
	if (!Array.isArray(images)) return [];
	const seen = new Set();
	return images
		.filter((image) => image && !image.Language && (image.ThumbnailUrl || image.Url))
		.sort((a, b) => ((b.VoteCount || 0) - (a.VoteCount || 0)) || ((b.CommunityRating || 0) - (a.CommunityRating || 0)))
		.map((image) => image.ThumbnailUrl || image.Url)
		.filter((url) => {
			if (seen.has(url)) return false;
			seen.add(url);
			return true;
		})
		.slice(0, max);
};

// Resolves to the urls, or to an empty list when the server has none or can't be asked. One
// lookup per title is kept, so moving back over a card never asks twice.
export const loadPeekStills = (api, item) => {
	const id = stillsTargetId(item);
	if (!id || !api || typeof api.getRemoteImages !== 'function') return Promise.resolve([]);
	if (cache.has(id)) return cache.get(id);
	const pending = Promise.resolve()
		.then(() => api.getRemoteImages(id, 'Backdrop'))
		.then((result) => pickTextlessStills(result && result.Images))
		.catch(() => []);
	if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
	cache.set(id, pending);
	return pending;
};

export const clearPeekStillsCache = () => cache.clear();
