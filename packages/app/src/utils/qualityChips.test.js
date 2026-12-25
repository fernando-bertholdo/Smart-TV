import {availableChips, chipsForSource, chipsFromSummary, versionsProfileFor} from './qualityChips';

const labels = (chips) => chips.map((c) => c.label);

describe('qualityChips', () => {
	test('4K Dolby Vision Atmos in order', () => {
		const source = {MediaStreams: [
			{Type: 'Video', Width: 3840, Height: 1608, VideoRangeType: 'DOVIWithHDR10'},
			{Type: 'Audio', Codec: 'eac3', Profile: 'Dolby Digital Plus + Dolby Atmos', Channels: 6, IsDefault: true}
		]};
		expect(labels(chipsForSource(source, {dolbyVision: true}))).toEqual(['4K', 'Dolby Vision', 'Atmos']);
	});

	test('a TV without Dolby Vision names the layer it shows', () => {
		const source = {MediaStreams: [{Type: 'Video', Width: 3840, Height: 2160, VideoRangeType: 'DOVIWithHDR10'}]};
		expect(labels(chipsForSource(source, {dolbyVision: false}))).toEqual(['4K', 'HDR10']);
	});

	test('SDR stereo 1080p shows only the resolution', () => {
		const source = {MediaStreams: [
			{Type: 'Video', Width: 1920, Height: 800, VideoRange: 'SDR'},
			{Type: 'Audio', Codec: 'aac', Channels: 2}
		]};
		expect(labels(chipsForSource(source))).toEqual(['1080p']);
	});

	test('summaries as the versions API words them', () => {
		expect(labels(chipsFromSummary('4K HDR10+ · HEVC · 25 GB'))).toEqual(['4K', 'HDR10+']);
		expect(labels(chipsFromSummary('4K Dolby Vision · HEVC · Blu-ray · Dolby · 12 GB'))).toEqual(['4K', 'Dolby Vision']);
		expect(labels(chipsFromSummary('1080p · H.264 · 6 GB'))).toEqual(['1080p']);
		expect(labels(chipsFromSummary('4K Dolby Vision HDR10+ · HEVC · 30 GB', {dolbyVision: false}))).toEqual(['4K', 'HDR10+']);
	});

	test('the profile of this TV picks its own option', () => {
		const answer = {estado: 'pronto', perfis: [
			{id: 'samsung-q7', opcao: {resumo: '4K Dolby Vision · HEVC · 21 GB'}},
			{id: 'tv-quarto', opcao: {resumo: '4K HDR10+ · HEVC · 25 GB'}}
		]};
		// Neither Samsung has Dolby Vision; the 2017 set is the one in the bedroom.
		expect(versionsProfileFor({dolbyVision: false, modelYear: 2017, tizenVersion: 3})).toBe('tv-quarto');
		expect(versionsProfileFor({dolbyVision: false, modelYear: 2018, tizenVersion: 4})).toBe('samsung-q7');
		expect(labels(availableChips(answer, 'tv-quarto', {dolbyVision: false}))).toEqual(['4K', 'HDR10+']);
		// Until the 2017 set's HDR10+ is confirmed, it is promised HDR10.
		expect(labels(availableChips(answer, 'tv-quarto', {dolbyVision: false, hdr10Plus: false}))).toEqual(['4K', 'HDR10']);
		expect(labels(availableChips(answer, 'samsung-q7', {dolbyVision: false}))).toEqual(['4K', 'HDR10']);
		expect(labels(availableChips(answer, 'samsung-q7', {dolbyVision: true}))).toEqual(['4K', 'Dolby Vision']);
	});
});
