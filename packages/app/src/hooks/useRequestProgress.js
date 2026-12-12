import {useEffect, useState} from 'react';
import {ensureStarted, getRequests, subscribe} from '../services/requestProgress';

// Local build: the homelab's view of the viewer's requests, kept fresh while anything shows it.
export function useRequestProgress(enabled = true) {
	const [requests, setRequests] = useState(getRequests);
	const [, setTick] = useState(0);
	useEffect(() => {
		if (!enabled) return undefined;
		ensureStarted();
		// Also re-render when a poster or title arrives, which doesn't change the list itself.
		return subscribe((list) => {
			setRequests(list);
			setTick((t) => t + 1);
		});
	}, [enabled]);
	return requests;
}

export default useRequestProgress;
