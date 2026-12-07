import {RETIRED_ROWS, SEEDED_ROWS, SEEDED_ROWS_KEY, applySeededRows, rowVisibleTo, seedCustomRows, seededRowOrder} from './localSeededRows';

const memoryStorage = (initial = {}) => {
	const data = {...initial};
	return {
		getItem: (key) => (key in data ? data[key] : null),
		setItem: (key, value) => { data[key] = String(value); },
		data
	};
};

describe('seeded custom rows', () => {
	it('adds every seeded row once and records it', () => {
		const {rows, seeded, changed} = seedCustomRows([], []);
		expect(changed).toBe(true);
		expect(rows.map((r) => r.id)).toEqual(SEEDED_ROWS.map((r) => r.id));
		expect(seeded).toEqual(SEEDED_ROWS.map((r) => r.id));
	});

	it('leaves a row deleted after seeding deleted', () => {
		const ids = SEEDED_ROWS.map((r) => r.id);
		const {rows, changed} = seedCustomRows([], ids);
		expect(changed).toBe(false);
		expect(rows).toEqual([]);
	});

	it('keeps a row the earlier bundle patch added instead of adding it twice', () => {
		const existing = [{id: 'custom_mf_top10_filmes_br', name: 'old', enabled: false}];
		const {rows} = seedCustomRows(existing, []);
		expect(rows.filter((r) => r.id === 'custom_mf_top10_filmes_br')).toEqual(existing);
		expect(rows).toHaveLength(SEEDED_ROWS.length);
	});

	it('seeds the settings in place and writes the flag', () => {
		const storage = memoryStorage();
		const settings = {customHomeRows: [{id: 'mine'}]};
		expect(applySeededRows(settings, storage)).toBe(true);
		expect(settings.customHomeRows[0].id).toBe('mine');
		expect(JSON.parse(storage.data[SEEDED_ROWS_KEY])).toHaveLength(SEEDED_ROWS.length);
		expect(applySeededRows(settings, storage)).toBe(false);
	});

	it('drops a retired row an earlier build seeded, and never adds it back', () => {
		const storage = memoryStorage({[SEEDED_ROWS_KEY]: JSON.stringify([...SEEDED_ROWS.map((r) => r.id), ...RETIRED_ROWS])});
		const settings = {customHomeRows: [{id: 'custom_mf_watchlist_fernando', name: 'Minha watchlist (Letterboxd)'}, {id: 'mine'}]};
		expect(applySeededRows(settings, storage)).toBe(true);
		expect(settings.customHomeRows.map((r) => r.id)).toEqual(['mine']);
		expect(applySeededRows(settings, storage)).toBe(false);
		expect(SEEDED_ROWS.some((r) => RETIRED_ROWS.includes(r.id))).toBe(false);
	});

	it('survives an unreadable flag', () => {
		const storage = memoryStorage({[SEEDED_ROWS_KEY]: 'not json'});
		const settings = {customHomeRows: []};
		expect(applySeededRows(settings, storage)).toBe(true);
		expect(settings.customHomeRows).toHaveLength(SEEDED_ROWS.length);
	});
});

describe('rows for one profile', () => {
	const row = {id: 'x', onlyUserId: '6bc358db3fae4dd09db1d4379bce8210'};

	it('shows a row with an owner only to that profile, dashes or not', () => {
		expect(rowVisibleTo(row, '6bc358db-3fae-4dd0-9db1-d4379bce8210')).toBe(true);
		expect(rowVisibleTo(row, '6BC358DB3FAE4DD09DB1D4379BCE8210')).toBe(true);
		expect(rowVisibleTo(row, 'someone-else')).toBe(false);
		expect(rowVisibleTo(row, null)).toBe(false);
	});

	it('reads the owner field the earlier patch wrote', () => {
		expect(rowVisibleTo({id: 'x', mfOnlyUser: 'abc'}, 'abc')).toBe(true);
		expect(rowVisibleTo({id: 'x', mfOnlyUser: 'abc'}, 'def')).toBe(false);
	});

	it('shows rows without an owner to everyone', () => {
		expect(rowVisibleTo({id: 'x'}, null)).toBe(true);
	});
});

describe('seeded row order', () => {
	it('places seeded rows right after Continue Watching', () => {
		expect(seededRowOrder('external-custom_mf_top10_filmes_br', new Map(), 3, 0)).toBeCloseTo(3.5);
		expect(seededRowOrder('external-custom_mf_top10_series_br', new Map(), 3, 1)).toBeCloseTo(3.501);
	});

	it('places the top 10 rows after Minha lista when the profile shows it', () => {
		const map = new Map([['latest-media', 2], ['seerr_watchlist', 3]]);
		expect(seededRowOrder('external-custom_mf_top10_filmes_br', map, 0, 0)).toBeCloseTo(3.5);
		expect(seededRowOrder('external-custom_mf_top10_series_br', map, 0, 1)).toBeCloseTo(3.501);
	});

	it('places live shows after the second because-you-watched row when there is one', () => {
		const map = new Map([['sinceyouwatched0', 7], ['sinceyouwatched1', 9]]);
		expect(seededRowOrder('external-custom_mf_shows_ao_vivo', map, 3, 0)).toBeCloseTo(9.5);
		expect(seededRowOrder('external-custom_mf_shows_ao_vivo', new Map([['sinceyouwatched0', 7]]), 3, 0)).toBeCloseTo(7.5);
	});

	it('leaves other custom rows alone', () => {
		expect(seededRowOrder('external-custom_123', new Map(), 3, 0)).toBeNull();
		expect(seededRowOrder(undefined, new Map(), 3, 0)).toBeNull();
	});
});
