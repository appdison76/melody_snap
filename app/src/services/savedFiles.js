import * as FileSystem from 'expo-file-system/legacy';
import MediaStoreModule from '../modules/MediaStoreModule';
import { getFoundSongs, getSongNames } from './database';
import { songName } from './songName';
import { noteUse } from './usage';

/** 다른 앱에서 받아 「내 음악」에 넣은 파일. 음악은 downloads, 제목과 가수는 metadata 에 있다(폴더 이름은 재생 모듈과 같아야 한다) */
const MUSIC_DIR = `${FileSystem.documentDirectory}downloads/`;
const INFO_DIR = `${FileSystem.documentDirectory}metadata/`;
const TYPES = { m4a: 'audio/mp4', mp3: 'audio/mpeg', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav' };
const extOf = (name) => name.split('.').pop().toLowerCase();
const plain = (title) => (title || '').replace(/[<>:"/\\|?*\s]+/g, ' ').trim().slice(0, 80).trim() || 'music';

/** 정확한 이름을 아는 노래: 음악 찾기로 찾은 것과 직접 고친 것. 영상 번호(없으면 파일 주소) → { title, artist } */
export const getKnownNames = async () => {
  try {
    const [found, mine] = await Promise.all([getFoundSongs(), getSongNames()]);
    return new Map([
      ...found.filter((s) => s.video_id && s.title).map((s) => [s.video_id, { title: s.title, artist: s.artist || '' }]),
      ...mine.map((s) => [s.song, { title: s.title, artist: s.artist }]),
    ]);
  } catch (error) {
    console.warn('[savedFiles] names', error);
    return new Map();
  }
};

/** 「내 음악」에 넣은 파일들. 설명 파일이 있는 것만 */
export const getSavedFiles = async () => {
  if (!(await FileSystem.getInfoAsync(INFO_DIR)).exists) return [];
  const names = await getKnownNames();
  const files = await Promise.all((await FileSystem.readDirectoryAsync(INFO_DIR)).map(async (infoName) => {
    try {
      const internalName = infoName.replace(/\.json$/, '');
      const fileUri = `${MUSIC_DIR}${internalName}`;
      const file = await FileSystem.getInfoAsync(fileUri);
      if (!file.exists || !file.size || !TYPES[extOf(internalName)]) return null;
      const info = JSON.parse(await FileSystem.readAsStringAsync(`${INFO_DIR}${infoName}`));
      return {
        fileUri,
        internalName,
        fileName: `${plain(info.title)}.${extOf(internalName)}`,
        song: names.get(fileUri) || songName(info.title, info.author),
        size: file.size,
        thumbnail: info.thumbnail || null,
        addedAt: info.addedAt,
      };
    } catch (error) {
      console.warn('[savedFiles]', infoName, error);
      return null;
    }
  }));
  return files.filter(Boolean);
};

/** 앱 안의 폴더에 이미 있는 음악 파일을 「내 음악」에 넣는다 */
export const keepFile = async (fileUri, { title, author, thumbnail }) => {
  await FileSystem.makeDirectoryAsync(INFO_DIR, { intermediates: true }).catch(() => {}); // 이미 있으면 그대로
  await FileSystem.writeAsStringAsync(`${INFO_DIR}${fileUri.split('/').pop()}.json`, JSON.stringify({ title, author, thumbnail, addedAt: Date.now() }));
};

export const deleteFile = async (file) => {
  await FileSystem.deleteAsync(file.fileUri, { idempotent: true });
  await FileSystem.deleteAsync(`${INFO_DIR}${file.internalName}.json`, { idempotent: true });
  if (file.thumbnail?.startsWith('file:')) await FileSystem.deleteAsync(file.thumbnail, { idempotent: true });
};

/** 다른 앱으로 보낸다. 받는 사람에게는 앱 안의 파일 이름 대신 노래 제목이 보인다 */
export const sendFile = async (file, title) => {
  noteUse('share');
  const type = extOf(file.internalName);
  const name = `${plain(title)}.${type}`;
  await MediaStoreModule.shareContentUri(await MediaStoreModule.getContentUri(file.fileUri, name), TYPES[type], name);
};

/** 폰에 있는 영상을 다른 앱으로 보낸다 */
export const sharePhoneFile = (uri, mime, fileName) => {
  noteUse('share');
  return MediaStoreModule.shareContentUri(uri, mime, fileName);
};

/** 폰의 음악 폴더에 넣는다. 다른 음악 앱에서도 제목과 가수가 보이도록 이름을 함께 넘긴다 */
export const saveFileToDevice = async (file) => MediaStoreModule.saveToMediaStore(file.fileUri, file.fileName, false, null, file.song.title, file.song.artist);
