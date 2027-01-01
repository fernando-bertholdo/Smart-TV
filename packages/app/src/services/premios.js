// Local build: awards (won and nominated) for titles, from the homelab companion API (port 8097).
//
// The companion keeps one weekly cache built from Wikidata and answers with text that is ready to
// show, so the TV does no work beyond a map lookup:
//   GET /v1/premios?tmdb=680,550&type=movie  -> {items: {"680": {card, line1, line2, wins, noms}}}
//   GET /v1/premios/680?type=movie           -> the same entry plus groups: [{ceremony, year, awards: [{name, won}]}]
// Lookups are batched: the rows ask for every title they show in one request, the answers stay in
// memory (and a small local copy for the next start), and a title with no awards is remembered as
// empty so it is never asked again. Any failure answers nothing, and the screen shows no awards.

import {getApiKey, getServerUrl, getServerType} from './jellyfinApi';
import {COMPANION_PORT} from './requestProgress';

const LS_KEY = 'moonfin_premios_v1';
const TTL_MS = 7 * 24 * 3600 * 1000;
const BATCH_MS = 120;
const MAX_IDS = 200;

const memory = new Map();          // "movie:680" -> entry | null
const listeners = new Set();
let pending = new Map();           // type -> Set(ids)
const inFlight = new Set();        // keys asked and not answered yet
let timer = null;
let loadedLocal = false;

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

const loadLocal = () => {
	if (loadedLocal) return;
	loadedLocal = true;
	try {
		const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
		if (saved && Date.now() - saved.at < TTL_MS && saved.items) {
			Object.keys(saved.items).forEach((k) => memory.set(k, saved.items[k]));
		}
	} catch (e) {
		// A broken copy is ignored.
	}
};

let saveTimer = null;
const saveLocal = () => {
	clearTimeout(saveTimer);
	saveTimer = setTimeout(() => {
		try {
			const items = {};
			memory.forEach((v, k) => { items[k] = v ? {card: v.card, short: v.short, badge: v.badge, seal: v.seal, icon: v.icon, line1: v.line1, line2: v.line2} : null; });
			localStorage.setItem(LS_KEY, JSON.stringify({at: Date.now(), items}));
		} catch (e) {
			// Storage full: keep the memory copy only.
		}
	}, 2000);
};

export const titleKey = (item) => {
	if (!item || item.Type === 'Episode' || item.Type === 'Season') return null;
	const ids = item.ProviderIds || {};
	const tmdb = item._tmdbId || ids.Tmdb || ids.tmdb || (item._seerr && item.id);
	if (!tmdb) return null;
	const series = item.Type === 'Series' || item.mediaType === 'tv' || item.Type === 'Episode';
	return `${series ? 'tv' : 'movie'}:${tmdb}`;
};

const flush = async () => {
	timer = null;
	const batch = pending;
	pending = new Map();
	const base = companionBase();
	const token = getApiKey?.();
	if (!base || !token) return;
	for (const [type, set] of batch) {
		const ids = Array.from(set);
		for (let i = 0; i < ids.length; i += MAX_IDS) {
			const chunk = ids.slice(i, i + MAX_IDS);
			chunk.forEach((id) => inFlight.add(`${type}:${id}`));
			try {
				const res = await fetch(`${base}/premios?type=${type}&tmdb=${chunk.join(',')}`, {headers: {Authorization: `MediaBrowser Token="${token}"`}});
				const data = res.ok ? await res.json() : null;
				const items = (data && data.items) || {};
				chunk.forEach((id) => memory.set(`${type}:${id}`, items[id] || null));
			} catch (e) {
				chunk.forEach((id) => memory.set(`${type}:${id}`, null));
			}
			chunk.forEach((id) => inFlight.delete(`${type}:${id}`));
		}
	}
	saveLocal();
	listeners.forEach((fn) => fn());
};

// Ask for the awards of these titles (cheap to call with the whole row on every render).
export const requestAwards = (items) => {
	loadLocal();
	let added = false;
	(items || []).forEach((item) => {
		const key = titleKey(item);
		if (!key || memory.has(key) || inFlight.has(key)) return;
		const [type, id] = key.split(':');
		if (!pending.has(type)) pending.set(type, new Set());
		if (!pending.get(type).has(id)) { pending.get(type).add(id); added = true; }
	});
	if (added && !timer) timer = setTimeout(flush, BATCH_MS);
};

// The entry for a title already known, or undefined while it is not.
export const awardsFor = (item) => {
	loadLocal();
	const key = titleKey(item);
	return key ? memory.get(key) : undefined;
};

export const subscribeAwards = (fn) => {
	listeners.add(fn);
	return () => listeners.delete(fn);
};

// The full list, for the drawer and the title page; one small request per title opened.
const fullCache = new Map();
export const fetchAwardsFull = async (item) => {
	const key = titleKey(item);
	const base = companionBase();
	const token = getApiKey?.();
	if (!key || !base || !token) return null;
	if (fullCache.has(key)) return fullCache.get(key);
	const [type, id] = key.split(':');
	try {
		const res = await fetch(`${base}/premios/${id}?type=${type}`, {headers: {Authorization: `MediaBrowser Token="${token}"`}});
		const data = res.ok ? await res.json() : null;
		fullCache.set(key, data);
		return data;
	} catch (e) {
		return null;
	}
};

export const __resetAwardsForTests = () => {
	memory.clear(); fullCache.clear(); pending = new Map(); loadedLocal = false;
};
