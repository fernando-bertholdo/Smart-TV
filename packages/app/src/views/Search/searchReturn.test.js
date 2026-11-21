import {clearSearchReturn, handOverSearchReturn, noteSearchPick, takeSearchReturn} from './searchReturn';

describe('search return', () => {
	beforeEach(() => clearSearchReturn());

	it('hands a pick over to the next mount, once', () => {
		noteSearchPick({query: 'dune'}, 'movies-item-2');
		expect(takeSearchReturn()).toBeNull();
		handOverSearchReturn();
		expect(takeSearchReturn()).toEqual({query: 'dune', focusId: 'movies-item-2'});
		expect(takeSearchReturn()).toBeNull();
	});

	it('gives nothing back when the screen closed without a pick', () => {
		handOverSearchReturn();
		expect(takeSearchReturn()).toBeNull();
	});

	it('forgets the search when Search is opened from the navigation', () => {
		noteSearchPick({query: 'dune'}, null);
		handOverSearchReturn();
		clearSearchReturn();
		expect(takeSearchReturn()).toBeNull();
	});
});
