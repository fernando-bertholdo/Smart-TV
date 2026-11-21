import {EXTERNAL_EVERY, RECENT_KEY, backdropImageType, externalBackdropItems, pickScreensaverBatch} from './screensaverPicks';

const memoryStorage = (initial = {}) => {
	const data = {...initial};
	return {getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data};
};
const lib = (id, backdrops = 1) => ({Id: id, Name: id, BackdropImageTags: Array.from({length: backdrops}, (_, i) => `t${i}`)});
const ext = (id) => ({Id: id, Name: id, _external: true, _externalBackdropUrl: `https://image.tmdb.org/t/p/w780/${id}.jpg`});
const noRandom = () => 0.99;

describe('screensaver picks', () => {
	it('puts titles shown lately at the back, oldest first', () => {
		const storage = memoryStorage({[RECENT_KEY]: JSON.stringify(['b', 'a'])});
		const out = pickScreensaverBatch([lib('a'), lib('b'), lib('c')], 3, {storage, random: noRandom});
		expect(out.map((i) => i.Id)).toEqual(['c', 'b', 'a']);
		expect(JSON.parse(storage.data[RECENT_KEY])).toEqual(['c', 'b', 'a']);
	});

	it('mixes in one outside title every third slide, at full size', () => {
		const rowData = [{items: [ext('x'), ext('y'), {...ext('z'), _seerrType: 'shortcut'}]}];
		const out = pickScreensaverBatch([lib('a'), lib('b'), lib('c'), lib('d')], 6, {rowData, storage: memoryStorage(), random: noRandom});
		expect(out[EXTERNAL_EVERY - 1].externalBackdropUrl).toMatch(/\/w1280\//);
		expect(out.filter((i) => i.externalBackdropUrl)).toHaveLength(2);
		expect(out.map((i) => i.Id)).not.toContain('z');
	});

	it('only ever uses the first or second backdrop', () => {
		const pickSecond = () => 0.1;
		const [many, one] = pickScreensaverBatch([lib('a', 5), lib('b', 1)], 2, {storage: memoryStorage(), random: pickSecond});
		expect(many.backdropIndex).toBe(1);
		expect(one.backdropIndex).toBe(0);
		expect(backdropImageType(many)).toBe('Backdrop/1');
		expect(backdropImageType(one)).toBe('Backdrop');
	});

	it('works without storage or home rows', () => {
		expect(pickScreensaverBatch([lib('a')], 5)).toHaveLength(1);
		expect(externalBackdropItems(null)).toEqual([]);
	});
});
