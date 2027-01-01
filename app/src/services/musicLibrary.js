import { useSyncExternalStore } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import Player from 'expo-music-player-module';
import MediaStoreModule from '../modules/MediaStoreModule';
import { AUTO_LISTS, autoList } from './autoLists';
import { setSongName } from './database';
import { getPlays, removeFromPlayer, renameInQueue } from './player';
import { addToPlaylists, createPlaylistWith, getAllPlaylistSongs, getPlaylists, removeFromPlaylist } from './playlistService';
import { deleteFile, getKnownNames, getSavedFiles } from './savedFiles';
import { plainFileName, songName, videoIdOf } from './songName';

/**
 * 「내 음악」의 노래 목록. 폰에 있는 것과 다른 앱에서 받아 넣은 것을 같은 모양으로 모은다.
 * song = { id, uri, title, artist, album, art, artZoom, source: 'app' | 'phone', videoId, addedAt, size, playlist_ids, playlistPlace, plays, lastPlayed, copies, file }
 * playlistPlace = { 재생목록 번호: 담은 순서 }, plays = 최근 한 달에 들은 횟수, lastPlayed = 마지막으로 들은 때
 * paths = copies 의 폴더와 파일 이름(음악만)
 * copies = 같은 노래라서 감춘 것까지 포함한 폰의 파일 주소들, file = 앱에 넣은 파일 정보(getSavedFiles)
 */
let state = { ready: false, songs: [], playlists: [], permission: null };
const listeners = new Set();
const set = (next) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useLibrary = () => useSyncExternalStore(subscribe, () => state);

const PERMISSION = Platform.Version >= 33 ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_AUDIO : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;

/** 폰의 음악을 봐도 되는지 묻는다. 'granted' | 'denied' | 'never_ask_again' */
export const askPhoneMusic = async () => {
  const answer = await PermissionsAndroid.request(PERMISSION);
  if (answer === PermissionsAndroid.RESULTS.GRANTED) await refreshLibrary();
  return answer;
};

// 노래가 아닌 소리와, 앨범이 아니라 폴더 이름일 뿐인 것
const NOT_MUSIC = /(^|\/)(Recordings|Voice Recorder|Call|Samsung Messages|Ringtones|Notifications|Alarms)\/|^음성 (메시지|\d{6})/i;
const unknown = (text) => !text || text === '<unknown>';
const key = (song) => `${song.title}|${song.artist}`.toLowerCase();

const fromApp = (file) => ({
  id: file.fileUri,
  uri: file.fileUri,
  title: file.song.title,
  artist: file.song.artist,
  album: '',
  art: file.thumbnail,
  artZoom: 1,
  source: 'app',
  videoId: null,
  addedAt: file.addedAt,
  size: file.size,
  names: [file.song.title, file.fileName],
  copies: [],
  paths: [],
  file,
});

const fromPhone = (m, knownNames) => {
  const videoId = videoIdOf(m.fileName);
  const album = !unknown(m.album) && m.album !== m.folder.split('/').filter(Boolean).pop() ? m.album : '';
  const name = knownNames.get(videoId) || knownNames.get(m.uri)
    || (unknown(m.artist) ? songName(plainFileName(m.title)) : { title: videoIdOf(`${m.title}.m4a`) ? plainFileName(m.title) : m.title, artist: m.artist });
  return {
    id: m.uri,
    uri: m.uri,
    ...name,
    album,
    // 앨범 그림이 없는 파일이면 화면에서 음표 그림으로 바뀐다
    art: videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : `content://media/external/audio/albumart/${m.albumId}`,
    artZoom: 1,
    source: 'phone',
    videoId,
    addedAt: m.addedAt,
    size: m.size,
    names: [m.title, m.fileName],
    duration: m.duration,
    copies: [m.uri],
    paths: [m.folder + m.fileName],
    file: null,
  };
};

const loadPhone = async (knownNames, appSongs) => {
  const list = (await MediaStoreModule.getPhoneMusic())
    .filter((m) => !NOT_MUSIC.test(m.folder) && !NOT_MUSIC.test(m.title || ''))
    .map((m) => fromPhone(m, knownNames))
    .sort((a, b) => (b.videoId ? 1 : 0) - (a.videoId ? 1 : 0) || b.addedAt - a.addedAt);
  const appByName = new Map(appSongs.map((s) => [key(s), s]));
  const seen = new Map();
  return list.filter((song) => {
    const same = appByName.get(key(song)) || seen.get(`${key(song)}|${Math.round(song.duration / 1000)}`);
    if (same) {
      same.copies.push(song.uri);
      same.paths.push(...song.paths);
      return false;
    }
    seen.set(`${key(song)}|${Math.round(song.duration / 1000)}`, song);
    return true;
  });
};

const load = async () => {
  const [files, knownNames, permitted, playlists, inPlaylists, plays] = await Promise.all([
    getSavedFiles(), getKnownNames(), PermissionsAndroid.check(PERMISSION), getPlaylists(), getAllPlaylistSongs(),
    getPlays().catch((error) => {
      console.error('[musicLibrary] plays', error);
      return new Map();
    }),
  ]);
  const appSongs = files.map(fromApp);
  let phone = [];
  if (permitted) phone = await loadPhone(knownNames, appSongs).catch((error) => {
    console.error('[musicLibrary] phone music', error);
    return [];
  });
  const songs = [...appSongs, ...phone].sort((a, b) => b.addedAt - a.addedAt);
  songs.forEach((song) => {
    song.playlistPlace = inPlaylists.get(song.id) || {};
    song.playlist_ids = Object.keys(song.playlistPlace);
    const heard = plays.get(song.id);
    song.plays = heard?.count || 0;
    song.lastPlayed = heard?.last || 0;
  });
  set({ ready: true, songs, playlists, permission: permitted });
  saveForCar(songs, playlists).catch((error) => console.error('[musicLibrary] car', error));
};

/** 앱을 열지 않아도 차 화면에 노래가 나오게 목록을 남겨 둔다 */
let savedForCar = null;
const saveForCar = async (songs, playlists) => {
  const place = new Map(songs.map((s, i) => [s.id, i]));
  const places = (list) => list.map((s) => place.get(s.id));
  const text = JSON.stringify({
    songs: songs.map(({ id, uri, title, artist, album, art, artZoom }) => ({ id, uri, title, artist, album, art: art || undefined, artZoom })),
    lists: [
      ...AUTO_LISTS.map(({ id }) => ({ id, songs: places(autoList(id, songs)) })),
      ...playlists.map((p) => ({ id: p.playlist_id, name: p.playlist_name, songs: places(songsIn(p.playlist_id, songs)) })),
    ],
  });
  if (text === savedForCar) return;
  await Player.setCatalog(text);
  savedForCar = text;
};

let loading = null;
let again = false;
/** 목록을 다시 읽는다. 읽는 중에 또 부르면 끝난 뒤 한 번 더 읽는다 */
export const refreshLibrary = () => {
  if (loading) {
    again = true;
    return loading;
  }
  loading = (async () => {
    do {
      again = false;
      await load().catch((error) => {
        console.error('[musicLibrary]', error);
        set({ ready: true });
      });
    } while (again);
    loading = null;
  })();
  return loading;
};

export const findSong = (id) => state.songs.find((s) => s.id === id);

const plain = (name) => plainFileName((name || '').replace(/\.(mp3|m4a|mp4|aac|ogg|opus|flac|wav|webm)$/i, '')).toLowerCase();

/** 크기가 똑같고 파일 이름이나 제목도 같으면 같은 노래로 본다. 길이가 같은 다른 노래는 크기도 같을 수 있다 */
export const findSameFile = ({ size, title, fileName }) => {
  const names = [title, fileName].map(plain).filter(Boolean);
  return state.songs.find((s) => size > 0 && s.size === size && s.names.some((n) => names.includes(plain(n))));
};

/** 재생목록의 노래를 담은 순서대로 */
export const songsIn = (playlistId, songs) => songs
  .filter((s) => s.playlistPlace[playlistId])
  .sort((a, b) => a.playlistPlace[playlistId] - b.playlistPlace[playlistId]);

/** 여러 노래를 여러 재생목록의 맨 뒤에 차례대로 담는다. 이미 있는 노래는 그대로 둔다 */
export const addSongsToPlaylists = async (songs, playlistIds) => {
  await addToPlaylists(songs.map((s) => s.id), playlistIds);
  await refreshLibrary();
};

export const takeOutOfPlaylist = async (songs, playlistId) => {
  await removeFromPlaylist(songs.map((s) => s.id), playlistId);
  await refreshLibrary();
};

export const saveAsPlaylist = async (name, ids) => {
  await createPlaylistWith(name, ids);
  await refreshLibrary();
};

/** 우리 앱에서 보이는 이름만 바꾼다. 앱과 폰에 같은 노래가 있으면 함께 바뀐다 */
export const renameSong = async (song, title, artist) => {
  await setSongName(song.videoId || song.id, title, artist);
  await renameInQueue(song.id, title, artist);
  await refreshLibrary();
};

/** withPhone: 폰의 음악 폴더에 있는 같은 노래도 함께 지운다. 폰의 것은 한 번에 지워야 안드로이드가 한 번만 묻는다 */
export const deleteSongs = async (songs, withPhone) => {
  for (const song of songs) await removeFromPlayer(song.id);
  for (const song of songs.filter((s) => s.source === 'app')) {
    await deleteFile(song.file);
  }
  const copies = withPhone ? songs.flatMap((s) => s.copies) : [];
  if (copies.length) await MediaStoreModule.deletePhoneMusic(copies);
  await refreshLibrary();
};
export const deleteSong = (song, withPhone) => deleteSongs([song], withPhone);
