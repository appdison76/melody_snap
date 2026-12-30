import { requireOptionalNativeModule } from 'expo-modules-core';

const native = requireOptionalNativeModule('AppUpdate');

/** 구글 플레이 전체 화면 업데이트를 띄운다. 결과: ok, canceled, failed, unavailable */
export const startImmediateUpdate = async () => {
  if (!native) return 'unavailable';
  return native.startImmediate().catch(() => 'failed');
};

/** 플레이 스토어 앱으로 이 앱 페이지를 연다. 못 열면 false */
export const openStorePage = () => native?.openStorePage() ?? false;
