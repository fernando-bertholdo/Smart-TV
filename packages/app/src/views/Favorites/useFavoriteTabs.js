// Loads the favorites behind the tabbed view, one request per type, fired together.

import {useCallback, useEffect, useRef, useState} from 'react';

import * as connectionPool from '../../services/connectionPool';
import {getActiveParentalFilter, withoutBlockedItems} from '../../services/parentalControls';
import {getMovie, getTv, getWatchlist} from '../../services/seerrApi';
import mapBounded from '../../utils/mapBounded';
import {withoutBlockedOrUnrated} from '../../utils/parentalFilter';
import {normalizeMediaItem} from '../../utils/seerrHomeRows';
import {hydrateWatchlistItems} from '../../utils/seerrHydration';
import {fetchMyListOrder} from '../../services/myListOrder';

import {
	ALL_FAVORITE_TABS, FAVORITE_TABS, FAVORITE_TAB_FIELDS, FAVORITE_TAB_PAGE_SIZE, FAVORITE_TAB_TYPES, WATCHLIST_TAB, bucketByTab,
	swapRequestCard, visibleTabs, watchlistCards, withRequestDetail
} from './favoriteTabs';

const emptyBuckets = () => {
	const buckets = {};
	ALL_FAVORITE_TABS.forEach((tab) => { buckets[tab.key] = []; });
	return buckets;
};

const emptyCounts = () => {
	const counts = {};
	ALL_FAVORITE_TABS.forEach((tab) => { counts[tab.key] = 0; });
	return counts;
};

// Silo's own watchlist of library titles, read whole, 200 at a time.
const SILO_WATCHLIST_PAGE = 200;
const SILO_WATCHLIST_MAX = 1000;
const readSiloWatchlist = async (api) => {
	const items = [];
	for (let start = 0; start < SILO_WATCHLIST_MAX; start += SILO_WATCHLIST_PAGE) {
		const result = await api.getItems({
			Recursive: true,
			Filters: 'IsInWatchlist',
			IncludeItemTypes: 'Movie,Series',
			StartIndex: start,
			Limit: SILO_WATCHLIST_PAGE,
			Fields: FAVORITE_TAB_FIELDS
		});
		const page = result?.Items || [];
		items.push(...page);
		if (page.length < SILO_WATCHLIST_PAGE) break;
	}
	return items;
};

// Request cards past those read so far, so the tab's count says how many there are to page through.
const unreadRequests = (body) => Math.max(0, (body?.totalResults || 0) - (body?.results?.length || 0));

// Silo's watchlist lists each title's age rating, so its cards go through the parental filter right away,
// and one with no rating stays out while any rating is blocked.
// The watchlist row's own date rides along as _listedAt, for whatever wants to say when a title joined the list.
const requestCardsOf = (items) => withoutBlockedOrUnrated(items.map((item) => {
	const card = item.contentRating ? {...normalizeMediaItem(item), OfficialRating: item.contentRating} : normalizeMediaItem(item);
	const out = item.createdAt ? {...card, _listedAt: item.createdAt} : card;
	return item.source ? {...out, _listSource: item.source} : out;
}), getActiveParentalFilter());

const ORDER_PAGE = 20;

// Seerr hands back its own watchlist in the order the titles were added, oldest first, 20 to a page.
// Newest first reads the pages from the last one back and turns each one around.
const newestFirstResults = (body) => [...(body?.results || [])].reverse();

// Each detail read waits out its own request, so no more than this many hold the server's connections at
// once and the rest stay free for the screen.
const DETAIL_READS = 3;

/**
 * `serverType` and `requestsReady` (signed in to Seerr, or to Silo's own requests) decide what the
 * watchlist tab can show.
 */
const useFavoriteTabs = ({api, sortBy, sortOrder, unifiedMode, enabled = true, serverType = null, requestsReady = false, watchlistNewestFirst = false}) => {
	const [itemsByKey, setItemsByKey] = useState(emptyBuckets);
	const [countsByKey, setCountsByKey] = useState(emptyCounts);
	const [isLoading, setIsLoading] = useState(true);
	const [watchlistLoading, setWatchlistLoading] = useState(true);

	// A sort change starts a fresh load while the last one may still be in flight,
	// so a stale response is thrown away rather than landing on top of the new list.
	const loadIdRef = useRef(0);
	const pagingRef = useRef({});
	// How far into each tab the server has been read. Paging from what's on screen instead would
	// ask again for rows the ratings filter dropped.
	const fetchedRef = useRef({});
	const countsRef = useRef(countsByKey);
	countsRef.current = countsByKey;
	// The requests watchlist pages by page number, and the last one read.
	const watchlistRef = useRef({page: 0, totalPages: 0, loading: false});

	// The watchlist's titles carry no backdrop or runtime, so each request card reads its title's detail
	// once the row is up, and is swapped in as soon as its own arrives. A reload replaces [state], which
	// drops the reads still waiting, and a failed read leaves the card as it was.
	const fillRequestCards = useCallback((cards, state) => mapBounded(cards, DETAIL_READS, async (card) => {
		if (watchlistRef.current !== state) return;
		const {mediaId, mediaType} = card._seerrRaw || {};
		const details = await (mediaType === 'tv' ? getTv(mediaId) : getMovie(mediaId)).catch(() => null);
		if (!details || watchlistRef.current !== state) return;
		const filled = withRequestDetail(card, details, normalizeMediaItem({...details, mediaType}));
		const blocked = withoutBlockedItems([filled]).length === 0;
		setItemsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: swapRequestCard(prev[WATCHLIST_TAB.key], filled, blocked)}));
	}), []);

	useEffect(() => {
		if (!enabled || !api) return undefined;

		const loadId = ++loadIdRef.current;
		let cancelled = false;
		pagingRef.current = {};
		fetchedRef.current = {};
		setIsLoading(true);

		const run = async () => {
			try {
				if (unifiedMode) {
					const all = await connectionPool.getFavoritesFromAllServers({
						includeItemTypes: FAVORITE_TAB_TYPES,
						fields: FAVORITE_TAB_FIELDS
					});
					if (cancelled || loadId !== loadIdRef.current) return;
					const pooled = bucketByTab(all);
					const pooledCounts = {};
					FAVORITE_TABS.forEach((tab) => { pooledCounts[tab.key] = pooled[tab.key].length; });
					setItemsByKey(pooled);
					setCountsByKey(pooledCounts);
					return;
				}

				const results = await Promise.all(FAVORITE_TABS.map(async (tab) => {
					try {
						return await api.getItems({
							Recursive: true,
							Filters: 'IsFavorite',
							IncludeItemTypes: tab.types,
							SortBy: sortBy,
							SortOrder: sortOrder,
							StartIndex: 0,
							Limit: FAVORITE_TAB_PAGE_SIZE,
							EnableTotalRecordCount: true,
							Fields: FAVORITE_TAB_FIELDS
						});
					} catch (err) {
						// One type failing leaves the other eight worth showing.
						console.error(`Failed to load ${tab.key} favorites:`, err);
						return null;
					}
				}));

				if (cancelled || loadId !== loadIdRef.current) return;

				const buckets = emptyBuckets();
				const counts = emptyCounts();
				FAVORITE_TABS.forEach((tab, index) => {
					const result = results[index];
					const fetched = result?.Items || [];
					fetchedRef.current[tab.key] = fetched.length;
					buckets[tab.key] = withoutBlockedItems(fetched);
					counts[tab.key] = result?.TotalRecordCount || fetched.length;
				});
				// The watchlist loads on its own, so a favorites reload keeps what it has.
				setItemsByKey((prev) => ({...buckets, [WATCHLIST_TAB.key]: prev[WATCHLIST_TAB.key] || []}));
				setCountsByKey((prev) => ({...counts, [WATCHLIST_TAB.key]: prev[WATCHLIST_TAB.key] || 0}));
			} finally {
				if (!cancelled && loadId === loadIdRef.current) setIsLoading(false);
			}
		};

		run();

		return () => { cancelled = true; };
	}, [api, sortBy, sortOrder, unifiedMode, enabled]);

	// The watchlist, apart from the favorites since it reads from the requests service too, which on Silo
	// is only ready once the signed in profile is.
	useEffect(() => {
		const clear = () => {
			watchlistRef.current = {page: 0, totalPages: 0, loading: false};
			setItemsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: []}));
			setCountsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: 0}));
		};
		if (!enabled || !api || unifiedMode) {
			clear();
			setWatchlistLoading(false);
			return undefined;
		}
		let cancelled = false;
		setWatchlistLoading(true);
		const run = async () => {
			const [library, first] = await Promise.all([
				serverType === 'silo' ? readSiloWatchlist(api).catch((err) => {
					console.error('Failed to load the Silo watchlist:', err);
					return [];
				}) : [],
				requestsReady ? getWatchlist(1).catch((err) => {
					console.error('Failed to load the requests watchlist:', err);
					return null;
				}) : null
			]);
			// The companion's order, when it has one, decides what comes first, read 20 at a time.
			const order = watchlistNewestFirst && requestsReady ? await fetchMyListOrder() : null;
			if (order && (order.length > 0 || !(first?.totalResults > 0))) {
				const ordered = requestCardsOf(await hydrateWatchlistItems(order.slice(0, ORDER_PAGE)));
				if (cancelled) return;
				const orderState = {page: 1, totalPages: 1, loading: false, order, offset: ORDER_PAGE};
				watchlistRef.current = orderState;
				const orderedCards = watchlistCards(withoutBlockedItems(library), ordered);
				setItemsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: orderedCards}));
				setCountsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: orderedCards.length + Math.max(0, order.length - ORDER_PAGE)}));
				fillRequestCards(orderedCards.filter((card) => card._seerr), orderState);
				return;
			}
			let opening = first;
			if (watchlistNewestFirst && (first?.totalPages || 0) > 1) {
				opening = await getWatchlist(first.totalPages).catch((err) => {
					console.error('Failed to load the end of the requests watchlist:', err);
					return null;
				});
				if (!opening) opening = {...first, page: 1, totalPages: 1};
			}
			const results = watchlistNewestFirst ? newestFirstResults(opening) : (opening?.results || []);
			const requestCards = requestCardsOf(await hydrateWatchlistItems(results));
			if (cancelled) return;
			const state = {
				page: opening?.page || 0,
				totalPages: first?.totalPages || 0,
				loading: false,
				newestFirst: watchlistNewestFirst,
				firstBody: first
			};
			watchlistRef.current = state;
			const cards = watchlistCards(withoutBlockedItems(library), requestCards);
			const unread = Math.max(0, (first?.totalResults || 0) - results.length);
			setItemsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: cards}));
			setCountsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: cards.length + unread}));
			fillRequestCards(cards.filter((card) => card._seerr), state);
		};
		run().catch((err) => console.error('Failed to load the watchlist:', err))
			.finally(() => { if (!cancelled) setWatchlistLoading(false); });
		return () => {
			cancelled = true;
			// Drops the detail reads this load still has waiting.
			watchlistRef.current = {page: 0, totalPages: 0, loading: false};
		};
	}, [api, serverType, requestsReady, unifiedMode, enabled, fillRequestCards, watchlistNewestFirst]);

	const loadMoreWatchlist = useCallback(async () => {
		const state = watchlistRef.current;
		if (state.order) {
			if (state.loading || state.offset >= state.order.length) return;
			state.loading = true;
			try {
				const chunk = state.order.slice(state.offset, state.offset + ORDER_PAGE);
				const cards = requestCardsOf(await hydrateWatchlistItems(chunk));
				if (watchlistRef.current !== state) return;
				state.offset += ORDER_PAGE;
				if (cards.length === 0) return;
				setItemsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: watchlistCards(prev[WATCHLIST_TAB.key], cards)}));
				fillRequestCards(cards, state);
			} catch (err) {
				console.error('Failed to load more of the watchlist:', err);
			} finally {
				state.loading = false;
			}
			return;
		}
		if (state.newestFirst) {
			if (!requestsReady || state.loading || state.page <= 1) return;
		} else if (!requestsReady || state.loading || state.page === 0 || state.page >= state.totalPages) return;
		state.loading = true;
		try {
			const next = state.newestFirst ? state.page - 1 : state.page + 1;
			const body = state.newestFirst && next === 1 && state.firstBody ? state.firstBody : await getWatchlist(next);
			const cards = requestCardsOf(await hydrateWatchlistItems(state.newestFirst ? newestFirstResults(body) : (body?.results || [])));
			if (watchlistRef.current !== state) return;
			state.page = state.newestFirst ? next : (body?.page || next);
			if (cards.length === 0) {
				state.totalPages = state.page;
				return;
			}
			setItemsByKey((prev) => ({...prev, [WATCHLIST_TAB.key]: watchlistCards(prev[WATCHLIST_TAB.key], cards)}));
			fillRequestCards(cards, state);
		} catch (err) {
			console.error('Failed to load more of the watchlist:', err);
		} finally {
			state.loading = false;
		}
	}, [requestsReady, fillRequestCards]);

	// The next page of one tab, asked for as its grid runs out. Multi server mode
	// already has everything in hand.
	const loadMore = useCallback(async (key) => {
		if (key === WATCHLIST_TAB.key) {
			loadMoreWatchlist();
			return;
		}
		if (unifiedMode || !api || !key) return;

		const loaded = fetchedRef.current[key] || 0;
		if (pagingRef.current[key] || loaded === 0) return;
		// The grid asks for more every time it settles, so a tab that is already all
		// here says so rather than asking the server again for nothing.
		if (loaded >= (countsRef.current[key] || 0)) return;

		const tab = FAVORITE_TABS.find((entry) => entry.key === key);
		if (!tab) return;

		pagingRef.current[key] = true;
		const loadId = loadIdRef.current;

		try {
			const result = await api.getItems({
				Recursive: true,
				Filters: 'IsFavorite',
				IncludeItemTypes: tab.types,
				SortBy: sortBy,
				SortOrder: sortOrder,
				StartIndex: loaded,
				Limit: FAVORITE_TAB_PAGE_SIZE,
				EnableTotalRecordCount: true,
				Fields: FAVORITE_TAB_FIELDS
			});

			if (loadId !== loadIdRef.current) return;

			const fetched = result?.Items || [];
			if (fetched.length === 0) return;
			fetchedRef.current[key] = loaded + fetched.length;

			const more = withoutBlockedItems(fetched);
			if (more.length === 0) return;
			setItemsByKey((prev) => ({...prev, [key]: [...(prev[key] || []), ...more]}));
		} catch (err) {
			console.error(`Failed to load more ${key} favorites:`, err);
		} finally {
			pagingRef.current[key] = false;
		}
	}, [api, sortBy, sortOrder, unifiedMode, loadMoreWatchlist]);

	const tabs = visibleTabs(itemsByKey);
	const totalCount = FAVORITE_TABS.reduce((sum, tab) => sum + (countsByKey[tab.key] || 0), 0);

	return {tabs, itemsByKey, countsByKey, totalCount, isLoading, watchlistLoading, loadMore};
};

export default useFavoriteTabs;
