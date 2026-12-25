// Local build (fork only): asks the homelab versions API (next to Jellyfin, port 8097) which
// versions a film outside the library could arrive in. One lookup per title is shared by everyone
// watching it, so opening the title page starts it and anything that asks later carries on with it;
// it stops once nobody watches, and a finished answer is kept for the session. The server keeps its
// own answer for hours, so a title seen again is quick there too.
import {getApiKey, getServerType, getServerUrl} from './jellyfinApi';
import {COMPANION_PORT} from './requestProgress';

const EVERY_MS = 2000;
const GIVE_UP_MS = 60 * 1000;
const entries = new Map();

const urlFor = (tmdbId, isTv, profile) => {
	if (getServerType?.() === 'plex') return null;
	const server = getServerUrl?.();
	if (!server) return null;
	try {
		const u = new URL(server);
		const q = `tmdb=${encodeURIComponent(tmdbId)}&tipo=${isTv ? 'tv' : 'movie'}&aparelho=${encodeURIComponent(profile)}`;
		return `${u.protocol}//${u.hostname}:${COMPANION_PORT}/v1/opcoes?${q}`;
	} catch (e) {
		return null;
	}
};

const fetchOnce = async (url) => {
	const token = getApiKey?.();
	if (!token) return {estado: 'falha'};
	try {
		const res = await fetch(url, {headers: {Authorization: `MediaBrowser Token="${token}"`}});
		if (!res.ok) return {estado: 'falha'};
		return await res.json();
	} catch (e) {
		return {estado: 'falha'};
	}
};

const run = async (key, entry) => {
	const deadline = Date.now() + GIVE_UP_MS;
	while (!entry.stopped) {
		const answer = await fetchOnce(entry.url);
		if (entry.stopped) break;
		const searching = answer?.estado === 'buscando';
		entry.latest = searching && Date.now() > deadline ? {estado: 'falha'} : answer;
		entry.listeners.forEach((fn) => fn(entry.latest));
		if (entry.latest?.estado !== 'buscando') break;
		await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
	}
	entry.running = false;
	// Only a real answer is kept; a failure is asked again next time.
	if (entry.latest?.estado !== 'pronto' && entries.get(key) === entry) entries.delete(key);
};

// Calls onAnswer with each answer ({estado: 'buscando' | 'pronto' | 'falha', ...}); returns the
// function that stops watching. Null when this server has no versions API.
export const watchVersions = ({tmdbId, isTv = false, profile}, onAnswer) => {
	const url = urlFor(tmdbId, isTv, profile);
	if (!url) return null;
	const key = url;
	let entry = entries.get(key);
	if (!entry) {
		entry = {url, listeners: new Set(), latest: null, running: false, stopped: false};
		entries.set(key, entry);
	}
	entry.listeners.add(onAnswer);
	if (entry.latest) onAnswer(entry.latest);
	if (!entry.running && entry.latest?.estado !== 'pronto') {
		entry.running = true;
		entry.stopped = false;
		run(key, entry);
	}
	const current = entry;
	return () => {
		current.listeners.delete(onAnswer);
		if (current.listeners.size === 0 && current.latest?.estado !== 'pronto') {
			current.stopped = true;
			if (entries.get(key) === current) entries.delete(key);
		}
	};
};

// Tests start from a clean slate.
export const resetVersionsLookups = () => entries.clear();
