import { useEffect, useState } from 'react';
import { getApplicationIconAsync, openApplication, startActivityAsync } from 'expo-intent-launcher';
import MediaStoreModule from '../modules/MediaStoreModule';
import { saveFileToDevice } from './savedFiles';
import { noteUse } from './usage';

const PACKAGE = 'com.sec.android.app.music';
let checking = null;

/** 삼성뮤직이 깔려 있는지 */
export const useSamsungMusic = () => {
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    checking ??= getApplicationIconAsync(PACKAGE).then(() => true, () => false);
    checking.then(setInstalled);
  }, []);
  return installed;
};

/** 삼성뮤직의 설정을 바로 연다. 재생목록 내보내기가 그 안에 있다. 못 열면 첫 화면이라도 연다 */
export const openSamsungSettings = () => startActivityAsync('com.sec.android.intent.action.SEC_APPLICATION_SETTINGS', {
  packageName: PACKAGE,
  className: 'com.samsung.android.app.music.settings.SettingsActivity',
}).catch((error) => {
  console.warn('[samsungMusic] settings', error);
  openApplication(PACKAGE);
});

const opening = new Set();

/**
 * 앱에 넣은 음악을 삼성뮤직으로 연다.
 * 삼성뮤직은 우리 앱 안의 파일을 못 읽으므로 폰의 음악 폴더에 먼저 넣는다(onPhone = 이미 있는 같은 노래의 주소).
 */
export const openInSamsungMusic = async (file, onPhone) => {
  if (opening.has(file.fileUri)) return; // 빨리 두 번 눌러도 한 번만 넣는다
  opening.add(file.fileUri);
  try {
    const uri = onPhone || await saveFileToDevice(file);
    noteUse('play');
    await MediaStoreModule.openInApp(PACKAGE, 'android.intent.action.VIEW', uri, 'audio/*');
  } finally {
    opening.delete(file.fileUri);
  }
};
