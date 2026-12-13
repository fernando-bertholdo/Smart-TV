// "New" on the Minha lista row: a title from the profile's watchlist that became playable since
// the profile last opened the home screen on this device. Nothing is tracked on the server: the
// device keeps one date per profile, and the badge comes from the date Seerr says the title
// reached the library. So adding an old film to the watchlist doesn't count, only its arrival
// does, and a badge lasts one visit, or until the title is opened.

const KEY_PREFIX = 'moonfin.homeArrivals.';
const AVAILABLE = 5;
const PARTIALLY_AVAILABLE = 4;

// The date the previous visit started, read once per profile and app session. The first visit
// on a device has none, so it shows no badges rather than calling the whole list new.
const sessionSince = new Map();
const opened = new Set();

const storage = () => {
	try {
		return typeof window !== 'undefined' ? window.localStorage : null;
	} catch {
		return null;
	}
};

export const arrivalsSince = (profileKey, now = Date.now()) => {
	if (!profileKey) return null;
	if (sessionSince.has(profileKey)) return sessionSince.get(profileKey);
	const store = storage();
	let since = null;
	try {
		const saved = store ? Number(store.getItem(KEY_PREFIX + profileKey)) : 0;
		since = saved > 0 ? saved : null;
		if (store) store.setItem(KEY_PREFIX + profileKey, String(now));
	} catch {
		since = null;
	}
	sessionSince.set(profileKey, since);
	return since;
};

export const isArrival = (item, since) => {
	if (!since || !item || opened.has(item.Id)) return false;
	const info = item.mediaInfo || {};
	if (info.status !== AVAILABLE && info.status !== PARTIALLY_AVAILABLE) return false;
	const added = Date.parse(info.mediaAddedAt || '');
	return Number.isFinite(added) && added > since;
};

export const markArrivalOpened = (id) => {
	if (id) opened.add(id);
};

// Lays the badge flag over the watchlist row, leaving every other row, and the row itself when
// nothing in it is new, untouched.
export const WATCHLIST_ROW_ID = 'seerr_watchlist';

export const withArrivals = (rows, since) => {
	if (!since || !Array.isArray(rows)) return rows;
	let changed = false;
	const next = rows.map((row) => {
		if (!row || row.id !== WATCHLIST_ROW_ID || !Array.isArray(row.items)) return row;
		if (!row.items.some((item) => isArrival(item, since))) return row;
		changed = true;
		return {...row, items: row.items.map((item) => (isArrival(item, since) ? {...item, _arrived: true} : item))};
	});
	return changed ? next : rows;
};

export const resetArrivalsForTests = () => {
	sessionSince.clear();
	opened.clear();
};
