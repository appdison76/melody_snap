import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { Linking } from 'react-native';
import { getRemoteSettings } from './remoteSettings';

/**
 * 노래를 몇 번 찾은 뒤 구글 별점 창을 띄운다. 횟수와 켜고 끄기는 콘솔에서 정하고, 한 사람에게 두 번까지만 부른다.
 * 창을 실제로 띄울지는 구글이 정하고 결과를 알려 주지 않아서, 설정에 「별점 남기기」를 따로 둔다.
 */
const KEY = '@review:state';
const MAX_ASKS = 2;
const PACKAGE = 'com.appdison76.app';

const read = async () => {
  try {
    return { finds: 0, asks: 0, ...JSON.parse((await AsyncStorage.getItem(KEY)) || '{}') };
  } catch (_) {
    return { finds: 0, asks: 0 };
  }
};
const write = (s) => AsyncStorage.setItem(KEY, JSON.stringify(s));

/** 노래를 찾을 때마다 한 번 */
export const noteSongFound = async () => {
  const s = await read();
  if (s.asks < MAX_ASKS) await write({ ...s, finds: s.finds + 1 }).catch(() => {});
};

/** 찾은 결과를 다 보고 첫 화면으로 돌아왔을 때. 물을 때가 됐으면 구글 별점 창을 부른다 */
export const askReviewIfDue = async () => {
  try {
    const { review } = await getRemoteSettings(0);
    const s = await read();
    if (!review.on || s.asks >= MAX_ASKS || s.finds < review.finds) return;
    if (!(await StoreReview.isAvailableAsync())) return;
    await write({ finds: 0, asks: s.asks + 1 });
    await StoreReview.requestReview();
    console.log('[Review] asked', s.asks + 1);
  } catch (e) {
    console.warn('[Review] 별점 창을 띄우지 못함', e?.message || e);
  }
};

/** 설정의 「별점 남기기」: 플레이스토어의 앱 페이지를 연다 */
export const openStorePage = () =>
  Linking.openURL(`market://details?id=${PACKAGE}`)
    .catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE}`))
    .catch(() => {});
