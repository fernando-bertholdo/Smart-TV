// Local build: custom home rows this household's TVs start with.
//
// Custom rows live only on the set (they don't sync through Moonbase), so each one is added once
// when the settings load. The ids already added are kept under SEEDED_ROWS_KEY, so a row someone
// deletes on the TV stays deleted. The key and the ids match what the earlier bundle patch wrote,
// so a TV that already has these rows doesn't get them twice.

export const SEEDED_ROWS_KEY = 'mfSeededRows';

const LIST_OWNER = 'fe.bertholdo7';

const listRow = (id, name, listname, extra = {}) => ({
	id,
	name,
	source: 'mdblist',
	type: 'list_url',
	params: {username: LIST_OWNER, listname},
	enabled: true,
	sortBy: 'none',
	sortOrder: 'desc',
	...extra
});

export const SEEDED_ROWS = [
	listRow('custom_mf_top10_filmes_br', 'Top 10 filmes em alta no Brasil', 'top-10-filmes-em-alta-no-brasil'),
	listRow('custom_mf_top10_series_br', 'Top 10 séries em alta no Brasil', 'top-10-series-em-alta-no-brasil'),
	listRow('custom_mf_shows_ao_vivo', 'Shows ao vivo', 'shows-ao-vivo')
];

// Rows seeded by an earlier build and since retired. The Letterboxd watchlist row is now part of
// Minha lista (the Seerr watchlist row), which holds those films plus what is added in Moonfin.
export const RETIRED_ROWS = ['custom_mf_watchlist_fernando'];

const SEEDED_PREFIX = 'custom_mf_';
const ROW_ID_PREFIX = 'external-';

// Where each seeded row sits: right after the first of these rows the home has, or after
// Continue Watching when it has none of them.
// Only rows switched on count. A profile showing Minha lista gets the top 10 rows right after it.
const PLACE_AFTER = {
	custom_mf_top10_filmes_br: ['seerr_watchlist'],
	custom_mf_top10_series_br: ['seerr_watchlist'],
	custom_mf_shows_ao_vivo: ['sinceyouwatched1', 'sinceyouwatched0']
};
// How far past that row, so rows anchored to the same one keep this order.
const PLACE_OFFSET = {};
const DEFAULT_OFFSET = 0.5;

const normalizeId = (id) => String(id || '').replace(/-/g, '').toLowerCase();

// The earlier bundle patch called the owner field mfOnlyUser, and rows it seeded still carry it.
const ownerOf = (row) => row?.onlyUserId || row?.mfOnlyUser || null;

export const rowVisibleTo = (row, userId) => {
	const owner = ownerOf(row);
	if (!owner) return true;
	return Boolean(userId) && normalizeId(owner) === normalizeId(userId);
};

/**
 * The stored rows with the seeded ones not added before appended. [seededIds] is what has been
 * added already, on this set.
 */
export const seedCustomRows = (customHomeRows, seededIds) => {
	const stored = Array.isArray(customHomeRows) ? customHomeRows : [];
	const rows = stored.filter((row) => !RETIRED_ROWS.includes(row?.id));
	const seeded = Array.isArray(seededIds) ? [...seededIds] : [];
	let changed = rows.length !== stored.length;
	SEEDED_ROWS.forEach((row) => {
		if (seeded.includes(row.id)) return;
		if (!rows.some((existing) => existing?.id === row.id)) rows.push({...row, params: {...row.params}});
		seeded.push(row.id);
		changed = true;
	});
	return {rows, seeded, changed};
};

const readSeeded = (storage) => {
	try {
		const parsed = JSON.parse(storage.getItem(SEEDED_ROWS_KEY) || '[]');
		return Array.isArray(parsed) ? parsed : [];
	} catch (e) {
		return [];
	}
};

/** Seeds [settings].customHomeRows in place, dropping retired rows. Returns whether anything changed. */
export const applySeededRows = (settings, storage = typeof localStorage === 'undefined' ? null : localStorage) => {
	if (!settings || !storage) return false;
	try {
		const {rows, seeded, changed} = seedCustomRows(settings.customHomeRows, readSeeded(storage));
		if (!changed) return false;
		settings.customHomeRows = rows;
		storage.setItem(SEEDED_ROWS_KEY, JSON.stringify(seeded));
		return true;
	} catch (e) {
		console.warn('[seededRows] could not seed the custom rows:', e);
		return false;
	}
};

/**
 * The home order of a seeded custom row, or null for any other row. [continueOrder] is where
 * Continue Watching sits and [index] the row's place in the list, which breaks ties.
 */
export const seededRowOrder = (rowId, rowOrderMap, continueOrder, index) => {
	if (typeof rowId !== 'string' || !rowId.startsWith(ROW_ID_PREFIX + SEEDED_PREFIX)) return null;
	const id = rowId.slice(ROW_ID_PREFIX.length);
	let anchor = Number.isFinite(continueOrder) ? continueOrder : 0;
	for (const after of PLACE_AFTER[id] || []) {
		const order = rowOrderMap?.get?.(after);
		if (Number.isFinite(order)) {
			anchor = order;
			break;
		}
	}
	const offset = PLACE_OFFSET[id] ?? DEFAULT_OFFSET;
	return anchor + offset + 0.001 * index;
};
