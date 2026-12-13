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


const episode = {Id: 'ep-1', Type: 'Episode'};

const version = (Id, width, audio) => ({
	Id, SupportsDirectPlay: true, SupportsDirectStream: true, Container: 'mkv',
	MediaStreams: [
		{Type: 'Video', Codec: width >= 3840 ? 'hevc' : 'h264', Width: width},
		...audio.map((Codec) => ({Type: 'Audio', Codec, Channels: 2}))
	]
});

beforeEach(async () => {
	await playback.reportStop(0);
	jest.clearAllMocks();
	jest.spyOn(console, 'log').mockImplementation(() => {});
	api.reportPlaybackStopped.mockResolvedValue(null);
	getDeviceProfile.mockResolvedValue({});
	getDeviceCapabilities.mockResolvedValue({});
	linkBitrate.mockResolvedValue(null);
});

const chosen = async (sources, options = {}) => {
	api.getPlaybackInfo.mockResolvedValue({PlaySessionId: 'session', MediaSources: sources});
	const result = await playback.getPlaybackInfo(episode.Id, {item: episode, ...options});
	return result.mediaSourceId;
};

describe('choosing a version without one picked', () => {
	test('a version with AAC beats a sharper one whose only audio is Opus', async () => {
		expect(await chosen([version('bluray-opus', 3840, ['opus']), version('webdl-aac', 1920, ['aac'])])).toBe('webdl-aac');
	});

	test('an Opus version still plays when it is the only one', async () => {
		expect(await chosen([version('bluray-opus', 1920, ['opus'])])).toBe('bluray-opus');
	});

	test('a version with Opus and an AAC track is not penalised', async () => {
		expect(await chosen([version('dual', 1920, ['opus', 'aac']), version('sd-aac', 1280, ['aac'])])).toBe('dual');
	});

	test('skips versions that already failed on this device while another remains', async () => {
		const sources = [version('a', 1920, ['eac3']), version('b', 1920, ['aac'])];
		expect(await chosen(sources, {excludeMediaSourceIds: ['a']})).toBe('b');
		expect(await chosen(sources, {excludeMediaSourceIds: ['a', 'b']})).toBe('a');
	});

	test('a version picked by hand wins over the scoring', async () => {
		expect(await chosen([version('webdl-aac', 1920, ['aac']), version('bluray-opus', 3840, ['opus'])], {mediaSourceId: 'bluray-opus'})).toBe('bluray-opus');
	});
});
