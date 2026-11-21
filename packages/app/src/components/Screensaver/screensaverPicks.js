// Local build: which backdrops the screensaver shows next.
//
// - Titles shown lately go to the back, so a night of screensaver doesn't keep coming back to the
//   same few. The ids are remembered on the set under RECENT_KEY (the key the earlier bundle patch
//   used, so its history carries over).
// - One slide in every EXTERNAL_EVERY comes from the profile's own home rows that point outside the
//   library (trending on Seerr, list rows, the watchlist), using their TMDB backdrop.
// - A library title with more than one backdrop shows its first or second one, never the rest,
//   which tend to be the weaker alternates.

export const RECENT_KEY = 'mfSsRecent';
const RECENT_CAP = 400;
export const EXTERNAL_EVERY = 3;

const readRecent = (storage) => {
	try {
		const list = JSON.parse(storage?.getItem(RECENT_KEY) || '[]');
		return Array.isArray(list) ? list : [];
	} catch (e) {
		return [];
	}
};

const writeRecent = (storage, ids) => {
	try {
		storage?.setItem(RECENT_KEY, JSON.stringify(ids.slice(-RECENT_CAP)));
	} catch (e) {
		// A full or missing storage only costs the anti-repeat memory.
	}
};

const shuffled = (items, random) => {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
};

// TMDB serves the row art small. The screensaver fills the screen, and the app draws at 1080p.
const fullSizeBackdrop = (url) => String(url).replace(/\/w(300|780)\//, '/w1280/');

/** Titles from the home rows that come from outside the library and carry a backdrop. */
export const externalBackdropItems = (rowData) => {
	const seen = new Set();
	const out = [];
	(rowData || []).forEach((row) => {
		(row?.items || []).forEach((item) => {
			if (!item || !item._externalBackdropUrl || item._seerrType === 'shortcut') return;
			if (!(item._seerr || item._external) || seen.has(item.Id)) return;
			seen.add(item.Id);
			out.push({Id: item.Id, Name: item.Name, Type: item.Type, externalBackdropUrl: fullSizeBackdrop(item._externalBackdropUrl)});
		});
	});
	return out;
};

// Not shown lately first, then the rest from the longest ago.
const freshFirst = (items, position) => {
	const fresh = items.filter((item) => !position.has(item.Id));
	const seen = items.filter((item) => position.has(item.Id)).sort((a, b) => position.get(a.Id) - position.get(b.Id));
	return {fresh, seen};
};

const backdropCount = (item) => {
	const own = item.BackdropImageTags || [];
	return own.length ? own.length : (item.ParentBackdropImageTags || []).length;
};

/**
 * The next [limit] slides from the library [items] (already in random order) and the [rowData]
 * of the home screen. Each slide gets backdropIndex 0 or 1, and the picks are remembered.
 */
export const pickScreensaverBatch = (items, limit, {rowData = null, storage = null, random = Math.random} = {}) => {
	const recent = readRecent(storage);
	const position = new Map(recent.map((id, index) => [id, index + 1]));

	const lib = freshFirst(items || [], position);
	const library = [...lib.fresh, ...lib.seen];
	const ext = freshFirst(externalBackdropItems(rowData), position);
	const external = [...shuffled(ext.fresh, random), ...ext.seen];

	const out = [];
	let li = 0;
	let ei = 0;
	while (out.length < limit && (li < library.length || ei < external.length)) {
		const externalTurn = out.length % EXTERNAL_EVERY === EXTERNAL_EVERY - 1;
		if (ei < external.length && (externalTurn || li >= library.length)) out.push(external[ei++]);
		else out.push(library[li++]);
	}

	const slides = out.map((item) => (item.externalBackdropUrl
		? item
		: {...item, backdropIndex: backdropCount(item) > 1 && random() < 0.5 ? 1 : 0}));

	const ids = slides.map((item) => item.Id);
	const picked = new Set(ids);
	writeRecent(storage, recent.filter((id) => !picked.has(id)).concat(ids));
	return slides;
};

/** The backdrop image type for a library slide: 'Backdrop' for the first, 'Backdrop/1' for the second. */
export const backdropImageType = (item) => (item?.backdropIndex ? `Backdrop/${item.backdropIndex}` : 'Backdrop');
