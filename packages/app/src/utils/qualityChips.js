// Local build (fork only): the short quality chips the Home drawer and the detail screens show for
// a title. A version in the library gets up to three, in a fixed order (resolution, picture, sound),
// for the version this TV opens; plain SDR and stereo get none. A film not in the library gets the
// best version it could be requested in, read out of the homelab versions API's summary line.
import {baseLayerLabel, videoRangeLabel} from './videoRange';

const resolutionLabel = (video) => {
	const w = video?.Width || 0;
	const h = video?.Height || 0;
	if (w <= 0 || h <= 0) return null;
	if (w >= 7600 || h >= 4300) return '8K';
	if (w >= 3800 || h >= 2000) return '4K';
	if (w >= 2500 || h >= 1400) return '1440p';
	if (w >= 1800 || h >= 1000) return '1080p';
	if (w >= 1200 || h >= 700) return '720p';
	return null;
};

// What this screen shows of the picture: a TV without Dolby Vision shows the layer under it.
const pictureLabel = (video, dolbyVision, hdr10Plus) => {
	let label = videoRangeLabel(video);
	if (label === 'Dolby Vision' && dolbyVision === false) label = baseLayerLabel(video);
	if (label === 'HDR10+' && hdr10Plus === false) label = 'HDR10';
	return label && label !== 'SDR' ? label : null;
};

// A set whose HDR10+ is not confirmed (the 2017 one) is promised no more than HDR10.
export const showsHdr10Plus = (capabilities) => {
	const year = Number(capabilities?.modelYear) || 0;
	const tizen = Number(capabilities?.tizenVersion) || 0;
	return !((year && year < 2018) || (tizen && tizen < 4));
};

const mainAudio = (streams) => {
	const audio = streams.filter((s) => s.Type === 'Audio');
	return audio.find((s) => s.IsDefault) || audio[0] || null;
};

const soundLabel = (audio) => {
	if (!audio) return null;
	const text = `${audio.Profile || ''} ${audio.DisplayTitle || ''}`.toLowerCase();
	if (text.includes('atmos')) return 'Atmos';
	if (text.includes('dts:x') || text.includes('dtsx')) return 'DTS:X';
	if (audio.Channels >= 8) return '7.1';
	if (audio.Channels >= 6) return '5.1';
	return null;
};

export const chipsForSource = (source, {dolbyVision, hdr10Plus} = {}) => {
	const streams = source?.MediaStreams || [];
	const video = streams.find((s) => s.Type === 'Video');
	return [
		video && resolutionLabel(video) && {label: resolutionLabel(video), kind: 'resolution'},
		video && pictureLabel(video, dolbyVision, hdr10Plus) && {label: pictureLabel(video, dolbyVision, hdr10Plus), kind: 'picture'},
		soundLabel(mainAudio(streams)) && {label: soundLabel(mainAudio(streams)), kind: 'sound'}
	].filter(Boolean);
};

// A screen without Dolby Vision (no Samsung TV has it) shows the HDR layer under it, which the
// summary names only when it is HDR10+; otherwise that layer is HDR10.
export const chipsFromSummary = (summary, {dolbyVision, hdr10Plus} = {}) => {
	const text = String(summary || '').toLowerCase();
	let res = null;
	if (/\b(2160p|4k|uhd)\b/.test(text)) res = '4K';
	else if (/\b1080[pi]?\b/.test(text)) res = '1080p';
	else if (/\b720p?\b/.test(text)) res = '720p';
	let pic = null;
	const hasDolbyVision = text.includes('dolby vision') || /\b(dv|dovi)\b/.test(text);
	if (hasDolbyVision && dolbyVision !== false) pic = 'Dolby Vision';
	else if (hasDolbyVision && !text.includes('hdr10+') && !text.includes('hdr10plus')) pic = 'HDR10';
	else if (text.includes('hdr10+') || text.includes('hdr10plus')) pic = 'HDR10+';
	else if (text.includes('hdr10')) pic = 'HDR10';
	else if (/\bhdr\b/.test(text)) pic = 'HDR';
	if (pic === 'HDR10+' && hdr10Plus === false) pic = 'HDR10';
	let sound = null;
	if (text.includes('atmos')) sound = 'Atmos';
	else if (text.includes('dts:x') || text.includes('dts-x')) sound = 'DTS:X';
	else if (text.includes('7.1')) sound = '7.1';
	else if (text.includes('5.1')) sound = '5.1';
	return [
		res && {label: res, kind: 'resolution'},
		pic && {label: pic, kind: 'picture'},
		sound && {label: sound, kind: 'sound'}
	].filter(Boolean);
};

// The device profile of the versions API that stands for this TV. Neither Samsung shows Dolby
// Vision, so the year tells them apart: the 2017 set in the bedroom (Tizen 3) has its own profile,
// and the 2018 Q7 any newer one.
export const versionsProfileFor = (capabilities) => (showsHdr10Plus(capabilities) ? 'samsung-q7' : 'tv-quarto');

// The chips of the best version for this TV out of an answer of the versions API.
export const availableChips = (answer, profileId, {dolbyVision, hdr10Plus} = {}) => {
	const profiles = answer?.perfis || [];
	const own = profiles.find((p) => p.id === profileId) || profiles.find((p) => p.padrao);
	const summary = own?.opcao?.resumo ||
		(answer?.versoes || []).find((v) => !v.nao_recomendada)?.resumo;
	return summary ? chipsFromSummary(summary, {dolbyVision, hdr10Plus}) : [];
};
