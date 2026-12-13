import {act, fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import Search from './Search';

const mockApi = {getLibraries: jest.fn(), search: jest.fn(), searchPeople: jest.fn()};
const mockAuth = {api: mockApi, serverUrl: 'http://server', hasMultipleServers: false};
const mockSettings = {settings: {}};
const mockSeerrSearch = jest.fn();

jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {jsxDEV: (type, props, key, staticChildren) => {
		const config = key === undefined ? props : {...props, key};
		return staticChildren && Array.isArray(props.children)
			? React.createElement(type, config, ...props.children)
			: React.createElement(type, config);
	}};
});
jest.mock('@enact/i18n/$L', () => (text) => text);
jest.mock('@enact/spotlight', () => ({focus: jest.fn(() => true), getCurrent: jest.fn()}));
jest.mock('@enact/spotlight/Pause', () => ({isPaused: () => false}));
const plain = (type) => {
	const React = require('react');
	return ({spotlightId, ...props}) => React.createElement(type, {...props, 'data-spotlight-id': spotlightId});
};
jest.mock('@enact/spotlight/Spottable', () => (type) => plain(type));
jest.mock('@enact/spotlight/SpotlightContainerDecorator', () => (config, type) => plain(type));
jest.mock('../../context/AuthContext', () => ({useAuth: () => mockAuth}));
jest.mock('../../context/SettingsContext', () => ({useSettings: () => mockSettings}));
jest.mock('../../context/SeerrContext', () => ({useSeerr: () => ({isEnabled: true, api: {search: mockSeerrSearch}, displayName: 'Seerr'})}));
jest.mock('../../services/connectionPool', () => ({}));
jest.mock('../../services/gamesApi', () => ({}));
jest.mock('../../services/parentalControls', () => ({withoutBlockedItems: (items) => items}));
jest.mock('../../hooks/useStorage', () => () => [[], jest.fn()]);
jest.mock('../../hooks/useItemMenuHold', () => () => ({}));
// The tab bar says which tab is active, and a pill press picks it.
jest.mock('../../components/DetailsTabBar', () => ({tabs, activeId, onSelect}) => {
	const React = require('react');
	return React.createElement('div', {'data-active': activeId}, tabs.map((tab) => (
		React.createElement('button', {key: tab.id, 'data-id': tab.id, onClick: () => onSelect(tab.id)}, tab.label)
	)));
});
jest.mock('../../components/LoadingSpinner', () => () => null);
jest.mock('../../components/ProxiedImage', () => () => null);
jest.mock('../../components/GameCard', () => () => null);
jest.mock('../../components/SpottableInput/SpottableInput', () => {
	const React = require('react');
	return React.forwardRef(({value, onChange}, ref) => React.createElement('input', {ref, value, onChange}));
});

const activeTab = () => document.querySelector('[data-active]').getAttribute('data-active');

// Holds Seerr's answer until the test lets it go, the way it lands after the library's.
const pendingSeerr = () => {
	let settle;
	mockSeerrSearch.mockImplementation(() => new Promise((resolve) => { settle = resolve; }));
	return (results) => act(async () => settle({results}));
};

const typeQuery = async (text) => {
	fireEvent.change(screen.getByRole('textbox'), {target: {value: text}});
	await act(async () => { jest.advanceTimersByTime(450); });
};

beforeEach(() => {
	jest.useFakeTimers();
	jest.clearAllMocks();
	Spotlight.focus.mockImplementation(() => true);
	mockApi.getLibraries.mockResolvedValue([]);
	mockApi.search.mockResolvedValue({Items: [{Id: 'm1', Type: 'Movie', Name: 'Alien'}]});
	mockApi.searchPeople.mockResolvedValue({Items: []});
});
afterEach(() => jest.useRealTimers());

test('opened from Discover, a search moves to Requests once they arrive, focus and all', async () => {
	const answer = pendingSeerr();
	render(<Search preferRequests />);
	await typeQuery('alien');
	expect(activeTab()).toBe('all');
	Spotlight.getCurrent.mockReturnValue(document.querySelector('[data-id="all"]'));
	await answer([{id: 1, mediaType: 'movie', title: 'Alien'}]);
	expect(activeTab()).toBe('seerr');
	await act(async () => { jest.advanceTimersByTime(10); });
	expect(Spotlight.focus).toHaveBeenLastCalledWith('[data-spotlight-id="search-tabs"] [data-id="seerr"]');
});

test('opened from Discover, a search with no requests stays on All', async () => {
	const answer = pendingSeerr();
	render(<Search preferRequests />);
	await typeQuery('alien');
	await answer([]);
	expect(activeTab()).toBe('all');
});

test('opened from Discover, a tab picked before the requests arrive is kept', async () => {
	const answer = pendingSeerr();
	render(<Search preferRequests />);
	await typeQuery('alien');
	fireEvent.click(document.querySelector('[data-id]:not([data-id="all"])'));
	const picked = activeTab();
	await answer([{id: 1, mediaType: 'movie', title: 'Alien'}]);
	expect(activeTab()).toBe(picked);
});

test('opened anywhere else, a search with requests stays on All', async () => {
	const answer = pendingSeerr();
	render(<Search />);
	await typeQuery('alien');
	await answer([{id: 1, mediaType: 'movie', title: 'Alien'}]);
	expect(activeTab()).toBe('all');
});

const tabLabels = () => [...document.querySelectorAll('[data-active] button')].map((b) => b.textContent);
const rowTitles = () => [...document.querySelectorAll('h2')].map((h) => h.firstChild.textContent);

test('a title only Seerr has still gets a Movies tab and leads the top row', async () => {
	mockApi.search.mockResolvedValue({Items: []});
	const answer = pendingSeerr();
	render(<Search />);
	await typeQuery('paprika');
	await answer([
		{id: 84437, mediaType: 'tv', name: 'Paprika', firstAirDate: '2018-01-01', voteCount: 1},
		{id: 4977, mediaType: 'movie', title: 'Paprika', releaseDate: '2006-01-01', voteCount: 3118}
	]);
	expect(tabLabels()).toEqual(['All: 2', 'Movies: 1', 'Series: 1', 'To request: 2']);
	expect(rowTitles()[0]).toBe('Top results');
	// Votes put the 2006 film ahead of the 2018 series.
	const top = document.querySelector('[data-spotlight-id="search-row-top"]');
	expect(top.querySelector('[data-kind]').getAttribute('data-id')).toBe('4977');
});

test('the Movies tab lists library movies and then the ones to request, without the owned copy', async () => {
	mockApi.search.mockResolvedValue({Items: [{Id: 'm1', Type: 'Movie', Name: 'Alien', ProviderIds: {Tmdb: '348'}}]});
	const answer = pendingSeerr();
	render(<Search />);
	await typeQuery('alien');
	await answer([
		{id: 348, mediaType: 'movie', title: 'Alien', voteCount: 15000},
		{id: 679, mediaType: 'movie', title: 'Aliens', voteCount: 10000}
	]);
	fireEvent.click(document.querySelector('[data-id="movies"]'));
	const cards = [...document.querySelectorAll('[data-spotlight-id="search-grid"] [data-kind]')];
	expect(cards.map((c) => `${c.getAttribute('data-kind')}:${c.getAttribute('data-id')}`)).toEqual(['jellyfin:m1', 'seerr:679']);
});

test('a year in the query is not searched as a word and picks that version', async () => {
	mockApi.search.mockResolvedValue({Items: []});
	const answer = pendingSeerr();
	render(<Search />);
	await typeQuery('oldboy 2013');
	expect(mockApi.search).toHaveBeenCalledWith('oldboy', expect.anything());
	expect(mockSeerrSearch).toHaveBeenCalledWith('oldboy');
	await answer([
		{id: 670, mediaType: 'movie', title: 'Oldboy', releaseDate: '2003-11-21', voteCount: 10523},
		{id: 87516, mediaType: 'movie', title: 'Oldboy', releaseDate: '2013-11-27', voteCount: 2242}
	]);
	const top = document.querySelector('[data-spotlight-id="search-row-top"]');
	expect(top.querySelector('[data-kind]').getAttribute('data-id')).toBe('87516');
});

test('remakes share one card in the rows and a decade chip narrows the results', async () => {
	mockApi.search.mockResolvedValue({Items: []});
	const answer = pendingSeerr();
	render(<Search />);
	await typeQuery('oldboy');
	await answer([
		{id: 670, mediaType: 'movie', title: 'Oldboy', releaseDate: '2003-11-21', voteCount: 10523},
		{id: 87516, mediaType: 'movie', title: 'Oldboy', releaseDate: '2013-11-27', voteCount: 2242}
	]);
	const seerrRow = document.querySelector('[data-spotlight-id="search-row-seerr"]');
	expect(seerrRow.querySelectorAll('[data-kind]')).toHaveLength(1);
	expect(seerrRow.textContent).toContain('+1 version');
	const chips = [...document.querySelectorAll('[data-spotlight-id="search-filters"] button')];
	expect(chips.map((c) => c.textContent)).toEqual(['2000s', '2010s']);
	fireEvent.click(chips[1]);
	expect(tabLabels()).toContain('To request: 1');
	const shown = document.querySelector('[data-spotlight-id="search-row-seerr"] [data-kind]');
	expect(shown.getAttribute('data-id')).toBe('87516');
	// Pressing the same chip again shows everything.
	fireEvent.click(document.querySelectorAll('[data-spotlight-id="search-filters"] button')[1]);
	expect(tabLabels()).toContain('To request: 2');
});
