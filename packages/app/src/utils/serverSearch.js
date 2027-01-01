// The rows the server built for a query, as the search screen shows them: each entry is a library
// card ({kind: 'jellyfin'}) or a title to request ({kind: 'seerr'}), in the server's order. Titles
// to request are left out when Seerr is off, and rows left empty are dropped.
export const serverSearchRows = (answer, {includeSeerr = true} = {}) => {
	const rows = [];
	(answer?.Rows || []).forEach((raw) => {
		const items = [];
		(raw?.Entries || []).forEach((entry) => {
			if (entry?.Item?.Id) items.push({kind: 'jellyfin', item: entry.Item});
			else if (includeSeerr && entry?.Seerr?.id) items.push({kind: 'seerr', item: entry.Seerr});
		});
		if (items.length === 0) return;
		const p = raw.Person;
		rows.push({
			id: `srv-${raw.Id || rows.length}`,
			kind: raw.Kind || '',
			title: raw.Title || '',
			items,
			person: p && typeof p.TmdbId === 'number'
				? {id: p.TmdbId, name: p.Name || '', role: p.Role === 'directing' ? 'directing' : 'acting'}
				: null
		});
	});
	return rows;
};

// The person the server found, in the shape the Movies and Series tabs already take, with the
// library titles the search by name would not bring.
export const serverPerson = (rows) => {
	const row = (rows || []).find((r) => r.kind === 'person' && r.person);
	if (!row) return null;
	return {
		...row.person,
		titles: row.items.filter((e) => e.kind === 'seerr').map((e) => e.item),
		library: row.items.filter((e) => e.kind === 'jellyfin').map((e) => e.item)
	};
};

// Suggestion names, without repeats or the text already typed.
export const suggestionNames = (answer, typed, fold, {includeSeerr = true} = {}) => {
	const seen = new Set([fold((typed || '').trim())]);
	const names = [];
	(answer?.Suggestions || []).forEach((s) => {
		const text = s?.Text;
		if (!text || (!s.InLibrary && !includeSeerr)) return;
		const key = fold(text);
		if (seen.has(key)) return;
		seen.add(key);
		names.push(text);
	});
	return names;
};
