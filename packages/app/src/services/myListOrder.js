// Local build: the order of My List, from the homelab companion API (port 8097, next to Jellyfin).
//
// Seerr keeps its own watchlist in insertion order and its dates can't be trusted for titles that came in
// together in one import, so the companion works out "most recent first": titles added since the import by
// their own date, then the imported ones in the order the source list (Letterboxd) holds them. It answers
// {items: [{tmdbId, mediaType, addedAt, source}]}, newest first. Anything else (no companion, an older one
// without the route, a network error) answers null, and the screen falls back to Seerr's own order.

import {getApiKey, getServerUrl, getServerType} from './jellyfinApi';
import {COMPANION_PORT} from './requestProgress';

const companionBase = () => {
	if (getServerType?.() === 'plex') return null;
	const server = getServerUrl?.();
	if (!server) return null;
	try {
		const u = new URL(server);
		return `${u.protocol}//${u.hostname}:${COMPANION_PORT}/v1`;
	} catch (e) {
		return null;
	}
};

// Its own route first; a companion that only has the requests route carries the same list there on request.
const ROUTES = [
	{path: '/minha-lista', pick: (data) => data},
	{path: '/pedidos?minha_lista=1', pick: (data) => (Array.isArray(data?.minha_lista) ? {items: data.minha_lista} : null)}
];

// Only the fields the screen needs, and only entries it can open.
export const orderEntries = (data) => (Array.isArray(data?.items) ? data.items : [])
	.filter((it) => it && it.tmdbId != null && (it.mediaType === 'movie' || it.mediaType === 'tv'))
	.map((it) => ({
		id: Number(it.tmdbId),
		mediaType: it.mediaType,
		createdAt: it.addedAt || null,
		source: it.source || null
	}));

export const fetchMyListOrder = async () => {
	const base = companionBase();
	const token = getApiKey?.();
	if (!base || !token) return null;
	for (const route of ROUTES) {
		try {
			const res = await fetch(base + route.path, {headers: {Authorization: `MediaBrowser Token="${token}"`}});
			if (res.ok) {
				const picked = route.pick(await res.json());
				if (picked) return orderEntries(picked);
			}
		} catch (e) {
			// Try the next route.
		}
	}
	return null;
};
