import {clearPeekStillsCache, loadPeekStills, pickTextlessStills, stillsTargetId} from './peekStills';

const img = (url, extra = {}) => ({Url: url + '-orig', ThumbnailUrl: url, Type: 'Backdrop', ...extra});

describe('peekStills', () => {
	beforeEach(() => clearPeekStillsCache());

	test('keeps only textless backdrops, best voted first, at most five', () => {
		const images = [
			img('a', {Language: 'en', VoteCount: 99}),
			img('b', {Language: null, VoteCount: 3}),
			img('c', {VoteCount: 10, CommunityRating: 5}),
			img('d', {VoteCount: 10, CommunityRating: 6}),
			img('e', {Language: ''}),
			img('f'), img('g'), img('h')
		];
		expect(pickTextlessStills(images)).toEqual(['d', 'c', 'b', 'e', 'f']);
	});

	test('drops duplicates and entries without a url', () => {
		expect(pickTextlessStills([img('a'), img('a'), {Type: 'Backdrop'}])).toEqual(['a']);
		expect(pickTextlessStills(null)).toEqual([]);
	});

	test('episodes use their series, outside titles have none', () => {
		expect(stillsTargetId({Type: 'Episode', Id: 'e1', SeriesId: 's1'})).toBe('s1');
		expect(stillsTargetId({Type: 'Movie', Id: 'm1'})).toBe('m1');
		expect(stillsTargetId({Type: 'Movie', Id: 'm1', _seerr: true})).toBe(null);
		expect(stillsTargetId({Type: 'MusicAlbum', Id: 'x'})).toBe(null);
	});

	test('asks the server once per title and survives a failure', async () => {
		const api = {getRemoteImages: jest.fn().mockResolvedValue({Images: [img('a'), img('b', {Language: 'pt'})]})};
		const item = {Type: 'Movie', Id: 'm1'};
		await expect(loadPeekStills(api, item)).resolves.toEqual(['a']);
		await loadPeekStills(api, item);
		expect(api.getRemoteImages).toHaveBeenCalledTimes(1);
		expect(api.getRemoteImages).toHaveBeenCalledWith('m1', 'Backdrop');

		const broken = {getRemoteImages: jest.fn().mockRejectedValue(new Error('nope'))};
		await expect(loadPeekStills(broken, {Type: 'Movie', Id: 'm2'})).resolves.toEqual([]);
		await expect(loadPeekStills({}, {Type: 'Movie', Id: 'm3'})).resolves.toEqual([]);
	});
});
