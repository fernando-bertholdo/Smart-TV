// Local build: the search screen comes back as it was when a result is opened and Back returns.
//
// The screen unmounts when a title opens, so what it showed is noted as the pick is made and
// handed over when it unmounts. The next mount starts from it, once. Opening Search from the
// navigation drops it, so only coming back to the screen restores the results.

let pending = null;
let saved = null;

/** Notes what the screen shows as a result is picked. [focusId] is the card's spotlight id. */
export const noteSearchPick = (state, focusId) => {
	pending = state ? {...state, focusId: focusId || null} : null;
};

/** Called as the screen unmounts: a pick noted on the way out becomes what the next mount gets. */
export const handOverSearchReturn = () => {
	saved = pending;
	pending = null;
};

/** What the next mount starts from, read once. */
export const takeSearchReturn = () => {
	const value = saved;
	saved = null;
	return value;
};

export const clearSearchReturn = () => {
	pending = null;
	saved = null;
};
