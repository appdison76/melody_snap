import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppOpenAd, AdEventType } from 'react-native-google-mobile-ads';
import { getRemoteSettings } from './remoteSettings';

/**
 * 앱을 켤 때 나오는 전체 화면 광고.
 * - 켜고 끄기, 처음 며칠 쉬기, 다음 광고까지의 시간은 콘솔에서 정한다 (기본: 3일 뒤부터, 24시간마다)
 * - 광고가 늦게 준비되거나 이미 노래를 찾기 시작했으면 띄우지 않는다
 */
const APP_OPEN_AD_UNIT_ID = 'ca-app-pub-2041836899811349/9546124002';
const FIRST_USE_KEY = '@ads:firstUse';
const LAST_SHOWN_KEY = '@ads:openAdLastShown';
const HOUR = 60 * 60 * 1000;
const MAX_WAIT_MS = 3000;

let appOpenAd = null;
let allowedPromise = null;
let finished = false; // 이번 실행에서 이미 띄웠거나 띄우지 않기로 함
let waiting = false;

const checkAllowed = async () => {
  try {
    const now = Date.now();
    const first = Number(await AsyncStorage.getItem(FIRST_USE_KEY));
    if (!first) {
      await AsyncStorage.setItem(FIRST_USE_KEY, String(now));
      return false;
    }
    const { ads } = await getRemoteSettings();
    if (!ads.open || now - first < ads.freeDays * 24 * HOUR) return false;
    const last = Number(await AsyncStorage.getItem(LAST_SHOWN_KEY)) || 0;
    return now - last >= ads.intervalHours * HOUR;
  } catch (e) {
    console.warn('[AppOpenAd] check failed', e?.message || e);
    return false;
  }
};

const isAllowed = () => {
  if (!allowedPromise) allowedPromise = checkAllowed();
  return allowedPromise;
};

function showNow() {
  if (finished || !appOpenAd?.loaded) return;
  finished = true;
  waiting = false;
  Promise.resolve(appOpenAd.show())
    .then(() => AsyncStorage.setItem(LAST_SHOWN_KEY, String(Date.now())))
    .catch((e) => console.warn('[AppOpenAd] show failed', e?.message || e));
}

/** 앱 시작 시 미리 준비 (띄워도 되는 때에만) */
export async function prepareColdStartAppOpenAd() {
  const allowed = await isAllowed();
  console.log('[AppOpenAd] allowed today:', allowed);
  if (!allowed || finished || appOpenAd) return;
  appOpenAd = AppOpenAd.createForAdRequest(APP_OPEN_AD_UNIT_ID, { requestNonPersonalizedAdsOnly: true });
  appOpenAd.addAdEventListener(AdEventType.LOADED, () => {
    if (waiting) showNow();
  });
  appOpenAd.addAdEventListener(AdEventType.ERROR, (error) => {
    finished = true;
    console.warn('[AppOpenAd] error', error?.message || error);
  });
  appOpenAd.load();
}

/** 버전 확인 뒤 한 번만 시도. 3초 안에 준비되지 않으면 이번에는 넘어간다 */
export async function showColdStartAppOpenAdIfReady() {
  if (!(await isAllowed()) || finished) return;
  waiting = true;
  showNow();
  setTimeout(cancelAppOpenAd, MAX_WAIT_MS);
}

/** 노래 찾기를 시작하면 광고가 끼어들지 않게 한다 */
export function cancelAppOpenAd() {
  finished = true;
  waiting = false;
}
