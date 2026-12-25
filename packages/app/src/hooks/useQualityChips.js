// Local build (fork only): the quality chips of a title, looked up once it is on screen.
//  - In the library: the version this TV opens, as {state: 'library', chips, others}.
//  - A film outside it: {state: 'searching'} while the homelab looks its versions up, then
//    {state: 'available', chips} with the best one this TV could get. Leaving stops the lookup
//    unless something else (such as the title page under the drawer) still watches it.
import {useEffect, useState} from 'react';
import {getApiForItem} from '../services/connectionPool';
import * as jellyfinApi from '../services/jellyfinApi';
import {sourceThisDevicePlays} from '../services/playback';
import {getDeviceCapabilities} from '../services/deviceProfile';
import {watchVersions} from '../services/versionsLookup';
import {isSeerrOnlyItem} from '../utils/seerrTarget';
import {availableChips, chipsForSource, showsHdr10Plus, versionsProfileFor} from '../utils/qualityChips';

const NONE = {state: 'none', chips: [], others: 0};
const PLAYABLE = ['Movie', 'Episode', 'Video', 'MusicVideo'];
const played = new Map();

const withSources = async (item) => {
	if (item.MediaSources?.[0]?.MediaStreams) return item;
	const api = getApiForItem(item) || jellyfinApi.api;
	const full = await api.getItemForDetail(item.Id);
	return {...item, MediaSources: full?.MediaSources || []};
};

const playedChips = (item) => {
	const key = `${item._serverId || ''}:${item.Id}:${item.MediaSources?.length || 0}`;
	if (!played.has(key)) {
		played.set(key, (async () => {
			const full = await withSources(item);
			const {source, capabilities} = await sourceThisDevicePlays(full);
			return {
				state: 'library',
				chips: chipsForSource(source, {dolbyVision: capabilities?.dolbyVision, hdr10Plus: showsHdr10Plus(capabilities)}),
				others: Math.max(0, (full.MediaSources?.length || 0) - 1)
			};
		})().catch(() => {
			played.delete(key);
			return NONE;
		}));
	}
	return played.get(key);
};

const lookupTarget = (item) => {
	if (!isSeerrOnlyItem(item)) return null;
	if (item._seerrMediaType === 'tv' || item.Type === 'Series') return null;
	const tmdbId = Number(item._seerrMediaId ?? item.ProviderIds?.Tmdb);
	return Number.isFinite(tmdbId) && tmdbId > 0 ? tmdbId : null;
};

const useQualityChips = (item, {enabled = true, delayMs = 0} = {}) => {
	const [value, setValue] = useState(NONE);
	const id = item?.Id;
	const tmdbId = item ? lookupTarget(item) : null;

	useEffect(() => {
		setValue(NONE);
		if (!enabled || !item) return undefined;
		let gone = false;
		let stop = null;
		let timer = null;
		if (tmdbId) {
			timer = setTimeout(async () => {
				const capabilities = await getDeviceCapabilities({}).catch(() => null);
				if (gone) return;
				const profile = versionsProfileFor(capabilities);
				setValue({state: 'searching', chips: [], others: 0});
				stop = watchVersions({tmdbId, isTv: false, profile}, (answer) => {
					if (gone) return;
					if (answer?.estado === 'buscando') setValue({state: 'searching', chips: [], others: 0});
					else if (answer?.estado === 'pronto') {
						const chips = availableChips(answer, profile, {dolbyVision: capabilities?.dolbyVision, hdr10Plus: showsHdr10Plus(capabilities)});
						setValue(chips.length ? {state: 'available', chips, others: 0} : NONE);
					} else setValue(NONE);
				});
				if (!stop) setValue(NONE);
			}, delayMs);
		} else if (PLAYABLE.includes(item.Type) && !isSeerrOnlyItem(item)) {
			playedChips(item).then((v) => {
				if (!gone) setValue(v);
			});
		}
		return () => {
			gone = true;
			clearTimeout(timer);
			if (stop) stop();
		};
		// The item's id and target are what matter; the object changes on every render upstream.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [id, tmdbId, enabled, delayMs]);

	return value;
};

export default useQualityChips;
