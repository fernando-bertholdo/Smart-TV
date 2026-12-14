import * as playback from './playback';
import * as jellyfinApi from './jellyfinApi';
import {getDeviceCapabilities, getDeviceProfile} from './deviceProfile';
import {linkBitrate} from './linkBitrate';

jest.mock('./jellyfinApi', () => {
	const server = {getPlaybackInfo: jest.fn(), closeLiveStream: jest.fn(), reportPlaybackStopped: jest.fn()};
	return {
		api: server,
		createApiForServer: () => server,
		getServerType: () => 'jellyfin',
		getServerUrl: () => 'http://server',
		getAuthHeader: () => 'MediaBrowser Token="key"',
		getAuthHeaderFor: (type, token) => `${type} ${token}`,
		getApiKey: () => 'key',
		getDeviceId: () => 'device',
		getTokenParam: () => 'ApiKey'
	};
});
jest.mock('./deviceProfile', () => ({
	getDeviceProfile: jest.fn(),
	getDeviceCapabilities: jest.fn()
}));
jest.mock('./linkBitrate', () => ({linkBitrate: jest.fn()}));
jest.mock('./video', () => ({
	getPlayMethod: () => 'DirectPlay',
	getMimeType: () => 'video/mp4',
	isAudioStreamPlayable: () => true,
	canRenderEmbeddedPgsInBand: () => false,
	rendersSubtitleInHost: () => false
}));
jest.mock('./storage', () => ({getFromStorage: async () => ({})}));
jest.mock('./serverLogger', () => ({serverLogger: {playback: jest.fn()}}));
jest.mock('./systemVolume', () => ({getVolumeState: jest.fn(), lastVolumeState: () => null}));
jest.mock('../platform', () => ({isVega: () => false, isXbox: () => false, isTizen: () => false}));

const {api} = jellyfinApi;


const named = (Id, Name, Size) => ({
	Id, Name, Size, SupportsDirectPlay: true, SupportsDirectStream: true, Container: 'mkv',
	MediaStreams: [{Type: 'Video', Codec: 'h264', Width: 1920}, {Type: 'Audio', Codec: 'aac', Channels: 2}]
});

beforeEach(async () => {
	await playback.reportStop(0);
	jest.clearAllMocks();
	jest.spyOn(console, 'log').mockImplementation(() => {});
	jest.spyOn(console, 'warn').mockImplementation(() => {});
	api.reportPlaybackStopped.mockResolvedValue(null);
	getDeviceProfile.mockResolvedValue({});
	getDeviceCapabilities.mockResolvedValue({});
	linkBitrate.mockResolvedValue(null);
});

// The item as the player loaded it, before the server replaced its versions.
const episode = {Id: 'ep-1', Type: 'Episode', MediaSources: [named('ep-1', 'Primary 1080p', 100), named('old-web', 'WEB-DL 1080p AAC', 200)]};

const replacedOnServer = (sources) => {
	api.getPlaybackInfo.mockImplementation(async (id, body) => (
		body.MediaSourceId && !sources.some((s) => s.Id === body.MediaSourceId)
			? {ErrorCode: 'NoCompatibleStream', MediaSources: []}
			: {PlaySessionId: 'session', MediaSources: sources}
	));
};

describe('reopening a version the server replaced while it played', () => {
	test('the same release comes back under its new id', async () => {
		replacedOnServer([named('ep-1', 'Primary 1080p', 100), named('new-web', 'WEB-DL 1080p AAC', 200)]);
		const result = await playback.getPlaybackInfo('ep-1', {item: episode, mediaSourceId: 'old-web', startPositionTicks: 5e9});
		expect(result.mediaSourceId).toBe('new-web');
		expect(result.url).toContain('new-web');
	});

	test('names that repeat are told apart by size', async () => {
		replacedOnServer([named('a', 'WEB-DL 1080p AAC', 999), named('b', 'WEB-DL 1080p AAC', 200)]);
		const result = await playback.getPlaybackInfo('ep-1', {item: episode, mediaSourceId: 'old-web'});
		expect(result.mediaSourceId).toBe('b');
	});

	test('a release that is gone leaves the pick to the device', async () => {
		replacedOnServer([named('ep-1', 'Primary 1080p', 100), named('other', 'BluRay 1080p', 300)]);
		const result = await playback.getPlaybackInfo('ep-1', {item: episode, mediaSourceId: 'old-web'});
		expect(['ep-1', 'other']).toContain(result.mediaSourceId);
	});

	test('an item that came without its versions uses the one the session is playing', async () => {
		const bare = {Id: 'ep-1', Type: 'Episode'};
		replacedOnServer([named('ep-1', 'Primary 1080p', 100), named('old-web', 'WEB-DL 1080p AAC', 200)]);
		const first = await playback.getPlaybackInfo('ep-1', {item: bare, mediaSourceId: 'old-web'});
		expect(first.mediaSourceId).toBe('old-web');
		replacedOnServer([named('ep-1', 'Primary 1080p', 100), named('new-web', 'WEB-DL 1080p AAC', 200)]);
		const reopened = await playback.getPlaybackInfo('ep-1', {item: bare, mediaSourceId: 'old-web', startPositionTicks: 9e9});
		expect(reopened.mediaSourceId).toBe('new-web');
	});

	test('a failure for a version the server still lists is not retried', async () => {
		api.getPlaybackInfo.mockImplementation(async (id, body) => (
			body.MediaSourceId ? {ErrorCode: 'NoCompatibleStream', MediaSources: []} : {PlaySessionId: 's', MediaSources: episode.MediaSources}
		));
		await expect(playback.getPlaybackInfo('ep-1', {item: episode, mediaSourceId: 'old-web'})).rejects.toThrow('NoCompatibleStream');
	});
});
