// Local build (fork only): how the viewer's media requests are moving through the homelab.
//
// The homelab runs a small companion API next to Jellyfin (port 8097) that sums up each Seerr
// request as one of three plain steps: in the queue, being prepared, ready. While preparing it says
// what is really happening (looking for a version, downloading, adding to the library), and a
// percentage only when one was measured. This module asks it now and then, remembers what it saw, and tells listeners
// when a request moves to another step. Servers without the companion answer 404 and are never
// asked again; anything else that goes wrong is simply retried on the next round.
import {api, getApiKey, getServerUrl, getServerType, getUserId} from './jellyfinApi';
import * as seerrApi from './seerrApi';

export const COMPANION_PORT = 8097;
const ACTIVE_MS = 20 * 1000;
const IDLE_MS = 2 * 60 * 1000;
// Just after this app sent a request, until it is listed.
const SENT_MS = 3 * 1000;
const SENT_FOR_MS = 45 * 1000;
// A finished request stays in view until the viewer starts watching it, or for a while if nobody
// does: briefly in the capsule, a day in the "On the way" row.
export const READY_MS = {capsule: 60 * 60 * 1000, row: 24 * 60 * 60 * 1000};

export const STAGES = ['fila', 'preparo', 'pronto'];
// Films wait for their Portuguese subtitle as a step of its own.
const STAGES_SUBTITLE = ['fila', 'preparo', 'legenda', 'pronto'];
const OPEN = new Set(['fila', 'preparo', 'legenda']);

const SHORT = {
	fila: 'Na fila',
	preparo: 'Preparando',
	legenda: 'Buscando a legenda',
	pronto: 'Pronto',
	atencao: 'Precisa de atenção',
	em_breve: 'Em breve'
};

const PASSO = {
	procurando: 'Procurando uma versão',
	baixando: 'Baixando na nuvem',
	biblioteca: 'Adicionando à biblioteca',
	trocando: 'Trocando pela versão escolhida'
};

export const STAGE_COLORS = {
	fila: '#8FA6C8',
	preparo: '#4F8CFF',
	legenda: '#4F8CFF',
	pronto: '#34C759',
	atencao: '#E5883A',
	em_breve: '#9AA3B2'
};
const SLOW_COLOR = '#FFCC66';

// Older servers sent five finer steps (and called an item merely queued "busca"); newer ones send
// "fase" with the three steps. Both end up as the three, with progresso as 0..1 or null.
const OLD = {pedido: 'fila', busca: 'fila', preparo: 'preparo', biblioteca: 'preparo'};
export const normalize = (r) => {
	const h = r.horarios || {};
	const fase = r.fase || OLD[r.etapa] || r.etapa;
	// Sent apart from "fase", which older apps would not understand.
	const etapa = fase === 'pronto' && r.legenda === 'buscando' ? 'legenda' : fase;
	const p = r.fase && typeof r.progresso === 'number' ? Math.min(1, Math.max(0, r.progresso)) : null;
	return {
		...r,
		etapa,
		passo: r.passo || (r.etapa === 'biblioteca' ? 'biblioteca' : null),
		progresso: p,
		lento: Boolean(r.lento),
		versao: r.versao || null,
		pedidoEm: h.pedido || null,
		desde: {fila: h.fila || h.busca || h.pedido || null, preparo: h.preparo || h.biblioteca || null, legenda: h.pronto || null, pronto: h.completo || h.pronto || null}
	};
};

let requests = [];
const seen = new Map();
let seeded = false;
let lastShown = '';
let unsupported = false;
let timer = null;
let polling = false;
const listeners = new Set();
const eventListeners = new Set();
const art = new Map();

const emit = () => listeners.forEach((fn) => fn(requests));

export const subscribe = (fn) => {
	listeners.add(fn);
	return () => listeners.delete(fn);
};

export const onRequestEvent = (fn) => {
	eventListeners.add(fn);
	return () => eventListeners.delete(fn);
};

export const getRequests = () => requests;
export const isOpen = (r) => OPEN.has(r.etapa);
export const stageShort = (etapa) => SHORT[etapa] || etapa;

const readyAt = (r) => {
	const t = r.horarios?.completo || r.horarios?.pronto;
	return t ? new Date(t).getTime() : 0;
};

export const colorOf = (r) => (r.lento && isOpen(r) ? SLOW_COLOR : STAGE_COLORS[r.etapa] || STAGE_COLORS.fila);

// Done, or a download that was measured. Otherwise rings and bars show that something is going on,
// not how much.
export const isMeasured = (r) => r.etapa === 'pronto' || typeof r.progresso === 'number';

// Being worked on right now, by an amount nobody measures.
export const isSpinning = (r) => r.etapa === 'legenda' || (r.etapa === 'preparo' && !isMeasured(r));

// Only what is known: finished steps plus a measured download. Never a guessed middle.
export const fractionOf = (r) => {
	if (r.etapa === 'pronto') return 1;
	const stages = r.etapa_legenda ? STAGES_SUBTITLE : STAGES;
	const i = Math.max(0, stages.indexOf(r.etapa));
	const inStep = typeof r.progresso === 'number' ? r.progresso : 0;
	return Math.min(0.98, (i + inStep) / (stages.length - 1));
};

export const hhmm = (t) => {
	const d = t ? new Date(t) : null;
	return d && !isNaN(d) ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
};

// "agora", "há 5 min", "há 1 h 10 min".
export const agoOf = (t, now = Date.now()) => {
	if (!t) return '';
	const m = Math.floor((now - new Date(t).getTime()) / 60000);
	if (isNaN(m)) return '';
	if (m < 1) return 'agora';
	if (m < 60) return `há ${m} min`;
	const rest = m % 60;
	return rest ? `há ${Math.floor(m / 60)} h ${rest} min` : `há ${Math.floor(m / 60)} h`;
};

// What is happening right now, in a few words: "Na fila · há 5 min", "Baixando na nuvem · 42%",
// "Adicionando à biblioteca", "Pronto · Assistir".
export const lineOf = (r, now = Date.now()) => {
	if (r.etapa === 'pronto') return 'Pronto · Assistir';
	if (r.etapa === 'fila') {
		const ago = agoOf(r.desde?.fila, now);
		if (!ago) return 'Na fila';
		return r.lento ? `Na fila ${ago}` : `Na fila · ${ago}`;
	}
	if (r.etapa === 'preparo') {
		const pct = typeof r.progresso === 'number' ? ` · ${Math.round(r.progresso * 100)}%` : '';
		return `${PASSO[r.passo] || (r.etapa_legenda ? 'Preparando o vídeo' : 'Preparando')}${pct}`;
	}
	if (r.etapa === 'legenda') return SHORT.legenda;
	return r.texto || SHORT[r.etapa] || r.etapa;
};

const artKey = (r) => `${r.tipo === 'tv' ? 'tv' : 'movie'}:${r.tmdb}`;

// Title and poster in the viewer's language come from Seerr; a miss is retried a bit later.
export const artFor = (r) => {
	const key = artKey(r);
	const known = art.get(key);
	if (known && (known.ok || Date.now() < known.retryAt)) return known;
	if (known?.loading) return known;
	art.set(key, {loading: true, retryAt: 0});
	const load = r.tipo === 'tv' ? seerrApi.getTv : seerrApi.getMovie;
	Promise.resolve()
		.then(() => load(r.tmdb))
		.then((d) => {
			const poster = d?.posterPath || d?.poster_path;
			art.set(key, {
				ok: true,
				title: d?.title || d?.name || null,
				poster: poster ? seerrApi.getImageUrl(poster, 'w342') : null,
				backdrop: d?.backdropPath ? seerrApi.getImageUrl(d.backdropPath, 'w1280') : null,
				libraryId: d?.mediaInfo?.jellyfinMediaId || d?.mediaInfo?.jellyfinMediaId4k || null
			});
		})
		.catch(() => art.set(key, {ok: false, retryAt: Date.now() + 15000}))
		.then(emit);
	return null;
};

export const titleOf = (r) => artFor(r)?.title || r.titulo || 'Pedido';
export const posterOf = (r) => artFor(r)?.poster || null;

// Library copies the viewer has started (played, or with a resume point), by Jellyfin id.
const started = new Map();
const isStarted = (r) => {
	const id = artFor(r)?.libraryId;
	return Boolean(id && started.get(id));
};

const checkStarted = () => {
	for (const r of requests) {
		if (r.etapa !== 'pronto' || Date.now() - readyAt(r) >= READY_MS.row) continue;
		const id = artFor(r)?.libraryId;
		if (!id || started.get(id) || !api?.getItem) continue;
		Promise.resolve()
			.then(() => api.getItem(id))
			.then((item) => {
				const d = item?.UserData || {};
				const now = Boolean(d.Played || d.PlaybackPositionTicks > 0 || d.LastPlayedDate);
				if (now !== Boolean(started.get(id))) {
					started.set(id, now);
					emit();
				}
			})
			.catch(() => {});
	}
};

// Finished requests the viewer has already looked at (opened the title), kept on the device per
// account so the notice doesn't come back after a restart.
const dismissedKey = () => `moonfin_local_requests_seen:${getUserId?.() || ''}`;
let dismissed = null;
const dismissedSet = () => {
	if (!dismissed) {
		try {
			dismissed = new Set(JSON.parse(window.localStorage.getItem(dismissedKey()) || '[]'));
		} catch (e) {
			dismissed = new Set();
		}
	}
	return dismissed;
};

// Opening a title's page counts as having seen the notice: a finished request for it leaves the
// capsule and the row. The list only holds the viewer's own requests, so only they can do this.
export const dismissTitle = ({tmdb, libraryId} = {}) => {
	const hits = requests.filter((r) => r.etapa === 'pronto' && (
		(tmdb && String(r.tmdb) === String(tmdb)) || (libraryId && artFor(r)?.libraryId === libraryId)
	));
	const set = dismissedSet();
	const fresh = hits.filter((r) => !set.has(r.pedido_id));
	if (!fresh.length) return;
	fresh.forEach((r) => set.add(r.pedido_id));
	try {
		window.localStorage.setItem(dismissedKey(), JSON.stringify([...set].slice(-200)));
	} catch (e) {
		// Storage full or unavailable: it still holds for this session.
	}
	emit();
};

// What the capsule and the row show: open requests first, then the ones that just finished and
// that the viewer hasn't started or opened yet.
export const visibleRequests = (list = requests, surface = 'row') => [
	...list.filter(isOpen),
	...list.filter((r) => r.etapa === 'pronto' && Date.now() - readyAt(r) < (READY_MS[surface] || READY_MS.row) &&
		!isStarted(r) && !dismissedSet().has(r.pedido_id))
];

const baseUrl = () => {
	if (getServerType?.() === 'plex') return null;
	const server = getServerUrl?.();
	if (!server) return null;
	try {
		const u = new URL(server);
		return `${u.protocol}//${u.hostname}:${COMPANION_PORT}/v1/pedidos`;
	} catch (e) {
		return null;
	}
};

// The minute counts for open requests too, so "há 5 min" keeps up.
const keyOf = (r) => `${r.pedido_id}${r.etapa}${r.passo}${r.progresso}${r.lento}${r.versao}${r.legenda_ptbr}${isOpen(r) ? new Date().getMinutes() : ''}`;

const apply = (raw) => {
	const list = raw.map(normalize);
	const before = requests.map(keyOf).join('|');
	requests = list;
	for (const r of list) {
		const prev = seen.get(r.pedido_id);
		seen.set(r.pedido_id, {etapa: r.etapa, legenda: r.legenda_ptbr});
		// The first answer only sets the baseline, so opening the app doesn't replay old news.
		if (!seeded) continue;
		// Waiting for the subtitle is no news: the notice comes when all is ready.
		if (r.etapa === 'legenda') continue;
		let event = null;
		if (!prev) event = {request: r, previous: null};
		else if (prev.etapa !== r.etapa) event = {request: r, previous: prev.etapa};
		else if (!prev.legenda && r.legenda_ptbr) event = {request: r, previous: r.etapa, subtitleArrived: true};
		if (event) eventListeners.forEach((fn) => fn(event));
	}
	seeded = true;
	const after = list.map(keyOf).join('|');
	// A finished request can also leave view just because time passed.
	const shown = ['capsule', 'row'].map((k) => visibleRequests(list, k).map((r) => r.pedido_id).join(',')).join('|');
	if (before !== after || shown !== lastShown) emit();
	lastShown = shown;
	checkStarted();
};

const poll = async () => {
	const url = baseUrl();
	const token = getApiKey?.();
	if (!url || !token) return false;
	try {
		const res = await fetch(url, {headers: {Authorization: `MediaBrowser Token="${token}"`}});
		if (res.status === 404) {
			unsupported = true;
			return true;
		}
		if (!res.ok) return true;
		const data = await res.json();
		apply(Array.isArray(data?.pedidos) ? data.pedidos : []);
	} catch (e) {
		// Network blips and the like: try again next round.
	}
	return true;
};

let sentAt = 0;
let knownWhenSent = new Set();

const awaitingSent = () => {
	if (!sentAt) return false;
	if (Date.now() - sentAt > SENT_FOR_MS || requests.some((r) => !knownWhenSent.has(r.pedido_id))) {
		sentAt = 0;
		return false;
	}
	return true;
};

const schedule = () => {
	clearTimeout(timer);
	timer = null;
	if (unsupported) return;
	timer = setTimeout(refresh, awaitingSent() ? SENT_MS : requests.some(isOpen) ? ACTIVE_MS : IDLE_MS); // eslint-disable-line no-nested-ternary
};

export async function refresh () {
	if (polling) return;
	polling = true;
	let asked = false;
	try {
		asked = await poll();
	} finally {
		polling = false;
		if (asked) schedule();
		else {
			clearTimeout(timer);
			timer = null;
		}
	}
}

// With nothing on its way the next question can be two minutes off, so a request sent from here
// is asked for at once.
seerrApi.onRequestSent?.(() => {
	sentAt = Date.now();
	knownWhenSent = new Set(requests.map((r) => r.pedido_id));
	refresh();
});

// Starts asking once; safe to call from every place that shows progress.
export const ensureStarted = () => {
	if (timer || unsupported || polling) return;
	refresh();
};

// After a sign-out or server switch, forget what the last account saw.
export const reset = () => {
	clearTimeout(timer);
	timer = null;
	requests = [];
	seen.clear();
	started.clear();
	sentAt = 0;
	dismissed = null;
	lastShown = '';
	seeded = false;
	unsupported = false;
	emit();
};

// What the app's Seerr selection handler needs to open this title: the library copy once it is
// there, otherwise the Seerr page.
export const selectionFor = (r) => ({
	mediaId: Number(r.tmdb),
	mediaType: r.tipo === 'tv' ? 'tv' : 'movie',
	libraryId: r.etapa === 'pronto' || r.etapa === 'legenda' ? artFor(r)?.libraryId || undefined : undefined
});

export const forTmdb = (tmdbId) => requests.find((r) => String(r.tmdb) === String(tmdbId)) || null;
