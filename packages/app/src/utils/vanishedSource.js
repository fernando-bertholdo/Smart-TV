// A server that lists remote streams as versions (Gelato on Jellyfin) can replace them while one is
// playing: it drops the version items and adds them again under new ids. The episode stays, but the
// id the player holds names nothing, so reopening it fails with NoCompatibleStream. The same release
// comes back under the new id with the same name, and when names repeat, the same size settles it.

const sizeOf = (source) => Number(source?.Size) || 0;

export const findSameVersion = (previous, sources) => {
	if (!previous || !Array.isArray(sources) || !sources.length) return null;
	const byName = previous.Name ? sources.filter((s) => s.Name === previous.Name) : [];
	if (byName.length === 1) return byName[0];
	const size = sizeOf(previous);
	if (size) {
		const pool = byName.length ? byName : sources;
		const bySize = pool.filter((s) => sizeOf(s) === size);
		if (bySize.length >= 1) return bySize[0];
	}
	return byName[0] || null;
};

// Whether a PlaybackInfo pinned to this id may ask again with no id because the version itself may
// have been replaced. Either the item listed the id among several versions, or the item came without
// its versions (a next episode or a remote PlayNow) and the id is the one the current session is
// playing. A lone listed version is the placeholder rule's to handle.
export const mayHaveVanished = (item, mediaSourceId, sessionSource) => {
	if (!mediaSourceId) return false;
	const ids = (item?.MediaSources || []).map((source) => source.Id);
	if (ids.length) return ids.length > 1 && ids.indexOf(mediaSourceId) !== -1;
	return sessionSource?.Id === mediaSourceId;
};
