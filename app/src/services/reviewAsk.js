import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Linking } from 'react-native';
import { texts } from '../locales/current';
import { getRemoteSettings } from './remoteSettings';

/**
 * 노래를 몇 번 찾은 뒤 구글 플레이 별점을 부탁한다. 횟수와 켜고 끄기는 콘솔에서 정한다.
 * 한 사람에게 두 번까지만 묻고, 「별점 주기」를 누르면 다시 묻지 않는다.
 */
const KEY = '@review:state';
const MAX_ASKS = 2;
const PACKAGE = 'com.appdison76.app';

const read = async () => {
  try {
    return { finds: 0, asks: 0, done: false, ...JSON.parse((await AsyncStorage.getItem(KEY)) || '{}') };
  } catch (_) {
    return { finds: 0, asks: 0, done: false };
  }
};
const write = (s) => AsyncStorage.setItem(KEY, JSON.stringify(s));

const openStore = () =>
  Linking.openURL(`market://details?id=${PACKAGE}`)
    .catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE}`))
    .catch(() => {});

/** 노래를 찾을 때마다 한 번 */
export const noteSongFound = async () => {
  const s = await read();
  if (!s.done) await write({ ...s, finds: s.finds + 1 }).catch(() => {});
};

/** 찾은 결과를 다 보고 첫 화면으로 돌아왔을 때. 물을 때가 됐으면 묻는다 */
export const askReviewIfDue = async () => {
  try {
    const { review } = await getRemoteSettings(0);
    const s = await read();
    if (!review.on || s.done || s.asks >= MAX_ASKS || s.finds < review.finds) return;
    await write({ finds: 0, asks: s.asks + 1, done: false });
    const t = texts();
    Alert.alert(t.reviewTitle, t.reviewMessage, [
      { text: t.reviewLater, style: 'cancel' },
      {
        text: t.reviewGo,
        onPress: () => {
          write({ finds: 0, asks: MAX_ASKS, done: true }).catch(() => {});
          openStore();
        },
      },
    ]);
  } catch (_) {}
};
