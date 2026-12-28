import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  useWindowDimensions,
    Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../contexts/LanguageContext';
import { C } from '../theme';
import { Screen, AppHeader, PillButton } from '../components/ui';
import { translations } from '../locales/translations';
import InlineNativeAd from '../components/InlineNativeAd';
import { exportData, pickAndImport } from '../services/exportImportService';

// 설정 화면 전용 언어별 fallback (translations 로드 문제 시 사용)
const SETTINGS_FALLBACK = {
  ko: { settingsTitle: '설정', appTitle: 'Melody Snap', error: '오류', notice: '알림', ok: '확인', cancel: '취소', exportData: '찜하기 백업', importData: '찜하기 가져오기', exportError: '내보내기에 실패했습니다.', importSuccess: '가져오기가 완료되었습니다.', importError: '가져오기에 실패했습니다.', importInvalidFile: 'Melody Snap 백업 파일이 아닙니다.', importFileHint: '백업 파일(melody_snap_backup.json)을 선택해주세요.', privacyPolicy: '개인정보처리방침', close: '닫기', privacySectionCollect: '수집하는 항목', privacyTextCollect: '본 앱은 회원가입이나 로그인을 요구하지 않으며, 어떠한 개인정보도 직접 수집하거나 저장하지 않습니다.', privacySectionAds: '광고 관련', privacyTextAds: '구글 애드몹(AdMob) 광고 송출을 위해 기기 식별자 및 광고 ID가 활용될 수 있습니다.', privacySectionData: '데이터 보관', privacyTextData: '녹음·음원 인식 결과 등 사용 데이터는 앱 내부 또는 사용자 기기에만 저장됩니다.', privacySectionContact: '문의', privacyTextContact: '서비스 관련 문의는 앱 스토어 또는 개발자에게 연락 주시기 바랍니다.' },
  en: { settingsTitle: 'Settings', appTitle: 'Melody Snap', error: 'Error', notice: 'Notice', ok: 'OK', cancel: 'Cancel', exportData: 'Backup Favorites', importData: 'Import Favorites', exportError: 'Export failed.', importSuccess: 'Import completed.', importError: 'Import failed.', importInvalidFile: 'Not a valid Melody Snap backup file.', importFileHint: 'Select your backup file (melody_snap_backup.json).', privacyPolicy: 'Privacy Policy', close: 'Close', privacySectionCollect: 'Data We Collect', privacyTextCollect: 'This app does not require sign-up or login and does not collect or store any personal information directly.', privacySectionAds: 'Advertising', privacyTextAds: 'Device identifiers and advertising IDs may be used for Google AdMob.', privacySectionData: 'Data Retention', privacyTextData: 'Usage data is stored only within the app or on your device.', privacySectionContact: 'Contact', privacyTextContact: 'For inquiries, please contact us via the app store or the developer.' },
  ja: { settingsTitle: '設定', appTitle: 'Melody Snap', error: 'エラー', notice: '通知', ok: 'OK', cancel: 'キャンセル', exportData: 'お気に入りをバックアップ', importData: 'お気に入りをインポート', exportError: 'エクスポートに失敗しました。', importSuccess: 'インポートが完了しました。', importError: 'インポートに失敗しました。', importInvalidFile: 'Melody Snapのバックアップファイルではありません。', importFileHint: 'バックアップファイル(melody_snap_backup.json)を選択してください。', privacyPolicy: 'プライバシーポリシー', close: '閉じる', privacySectionCollect: '収集する項目', privacyTextCollect: '本アプリは個人情報を直接収集・保存しません。', privacySectionAds: '広告について', privacyTextAds: 'Google AdMobのためデバイス識別子等が利用される場合があります。', privacySectionData: 'データの保管', privacyTextData: '利用データはアプリ内または端末内にのみ保存されます。', privacySectionContact: 'お問い合わせ', privacyTextContact: 'お問い合わせはアプリストアまたは開発者まで。' },
  zh: { settingsTitle: '设置', appTitle: 'Melody Snap', error: '错误', notice: '通知', ok: '确定', cancel: '取消', exportData: '收藏备份', importData: '收藏导入', exportError: '导出失败。', importSuccess: '导入完成。', importError: '导入失败。', importInvalidFile: '不是有效的 Melody Snap 备份文件。', importFileHint: '请选择备份文件(melody_snap_backup.json)。', privacyPolicy: '隐私政策', close: '关闭', privacySectionCollect: '收集的项目', privacyTextCollect: '本应用不直接收集或存储个人信息。', privacySectionAds: '广告相关', privacyTextAds: '可能使用设备标识符和广告 ID 用于 Google AdMob。', privacySectionData: '数据保存', privacyTextData: '使用数据仅保存在应用内或您的设备上。', privacySectionContact: '联系', privacyTextContact: '请通过应用商店或开发者联系我们。' },
};

function getT(currentLanguage) {
  const lang = currentLanguage && SETTINGS_FALLBACK[currentLanguage] ? currentLanguage : 'ko';
  const fromTranslations = translations[currentLanguage] || translations.ko || {};
  const fallback = SETTINGS_FALLBACK[lang] || SETTINGS_FALLBACK.ko;
  return new Proxy(fallback, {
    get(_, key) {
      const v = fromTranslations[key];
      if (v != null && String(v).trim() !== '' && !String(v).startsWith('?')) return v;
      return fallback[key];
    },
  });
}

export default function SettingsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { currentLanguage } = useLanguage();
  const t = getT(currentLanguage);
  const [isPrivacyModalVisible, setIsPrivacyModalVisible] = useState(false);
  const [exportImportLoading, setExportImportLoading] = useState(false);
  const { height: windowHeight } = useWindowDimensions();

  const handleExport = async () => {
    setExportImportLoading(true);
    try {
      const result = await exportData();
      // shareAsync는 공유창을 뒤로가기로 닫아도 resolve하므로, 성공 알림은 띄우지 않음
      if (!result.success && result.error) {
        Alert.alert(t.error ?? '오류', result.error);
      }
    } catch (err) {
      Alert.alert(t.error ?? '오류', (t.exportError ?? '내보내기에 실패했습니다.') + (err?.message ? '\n' + err.message : ''));
    } finally {
      setExportImportLoading(false);
    }
  };

  const handleImport = async () => {
    Alert.alert(
      t.importData ?? '데이터 가져오기',
      t.importFileHint ?? '백업 파일(melody_snap_backup.json)을 선택해주세요.',
      [
        { text: t.cancel ?? '취소', style: 'cancel' },
        {
          text: t.ok ?? '확인',
          onPress: async () => {
            setExportImportLoading(true);
            try {
              const result = await pickAndImport();
              if (result.canceled) return;
              if (result.success && result.counts) {
                const { pins, favorites } = result.counts;
                const msg = (t.importSuccess ?? '가져오기가 완료되었습니다.').replace('{pins}', pins).replace('{favorites}', favorites);
                Alert.alert(t.notice ?? '알림', msg);
              } else {
                Alert.alert(t.notice ?? '알림', t.importSuccess ?? '가져오기가 완료되었습니다.');
              }
            } catch (err) {
              const msg = err?.message?.includes('Melody Snap') ? (t.importInvalidFile ?? 'Melody Snap 백업 파일이 아닙니다.') : ((t.importError ?? '가져오기에 실패했습니다.') + (err?.message ? '\n' + err.message : ''));
              Alert.alert(t.error ?? '오류', msg);
            } finally {
              setExportImportLoading(false);
            }
          },
        },
      ]
    );
  };

  return (
    <Screen>
      <AppHeader title={t.settingsTitle ?? '설정'} onBack={() => navigation?.goBack()} />
      <ScrollView style={styles.content}>
        <TouchableOpacity
          style={styles.menuRow}
          onPress={handleExport}
          disabled={exportImportLoading}
          activeOpacity={0.7}
        >
          <Ionicons name="cloud-upload-outline" size={22} color={C.accent} />
          <Text style={styles.menuLabel}>{t.exportData ?? '데이터 내보내기'}</Text>
          {exportImportLoading ? <ActivityIndicator size="small" color={C.sub} /> : <Ionicons name="chevron-forward" size={20} color={C.sub} />}
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.menuRow}
          onPress={handleImport}
          disabled={exportImportLoading}
          activeOpacity={0.7}
        >
          <Ionicons name="download-outline" size={22} color={C.accent} />
          <Text style={styles.menuLabel}>{t.importData ?? '데이터 가져오기'}</Text>
          <Ionicons name="chevron-forward" size={20} color={C.sub} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.menuRow}
          onPress={() => setIsPrivacyModalVisible(true)}
          activeOpacity={0.7}
        >
          <Ionicons name="document-text-outline" size={22} color={C.accent} />
          <Text style={styles.menuLabel}>{t.privacyPolicy ?? '개인정보처리방침'}</Text>
          <Ionicons name="chevron-forward" size={20} color={C.sub} />
        </TouchableOpacity>
      </ScrollView>
      <View
        style={[
          styles.bottomNativeAdWrap,
          { paddingBottom: Math.max(insets.bottom, 16) },
        ]}
      >
        <InlineNativeAd flushHorizontal style={{ marginTop: 8 }} />
      </View>

      {/* 개인정보처리방침 Modal */}
      <Modal
        visible={isPrivacyModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsPrivacyModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { height: windowHeight * 0.58 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t.privacyPolicy ?? '개인정보처리방침'}</Text>
            </View>
            <ScrollView
              style={styles.modalContent}
              contentContainerStyle={styles.modalContentContainer}
              showsVerticalScrollIndicator
            >
              <View style={styles.privacySection}>
                <Text style={styles.privacySectionTitle}>{t.privacySectionCollect ?? '수집하는 항목'}</Text>
                <Text style={styles.privacyText}>{t.privacyTextCollect ?? '본 앱은 회원가입이나 로그인을 요구하지 않으며, 어떠한 개인정보도 직접 수집하거나 저장하지 않습니다.'}</Text>
              </View>
              <View style={styles.privacySection}>
                <Text style={styles.privacySectionTitle}>{t.privacySectionAds ?? '광고 관련'}</Text>
                <Text style={styles.privacyText}>{t.privacyTextAds ?? '구글 애드몹(AdMob) 광고 송출을 위해 기기 식별자 및 광고 ID가 활용될 수 있습니다.'}</Text>
              </View>
              <View style={styles.privacySection}>
                <Text style={styles.privacySectionTitle}>{t.privacySectionData ?? '데이터 보관'}</Text>
                <Text style={styles.privacyText}>{t.privacyTextData ?? '녹음·음원 인식 결과 등 사용 데이터는 앱 내부 또는 사용자 기기에만 저장됩니다.'}</Text>
              </View>
              <View style={styles.privacySection}>
                <Text style={styles.privacySectionTitle}>{t.privacySectionContact ?? '문의'}</Text>
                <Text style={styles.privacyText}>{t.privacyTextContact ?? '서비스 관련 문의는 앱 스토어 또는 개발자에게 연락 주시기 바랍니다.'}</Text>
              </View>
            </ScrollView>
            <PillButton primary title={t.close ?? '닫기'} style={styles.modalCloseButton} onPress={() => setIsPrivacyModalVisible(false)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, paddingTop: 8 },
  menuRow: { flexDirection: 'row', alignItems: 'center', minHeight: 60, marginHorizontal: 20, marginBottom: 10, paddingHorizontal: 16, borderWidth: 1, borderColor: C.line, borderRadius: 16, backgroundColor: C.card },
  menuLabel: { flex: 1, marginLeft: 12, fontSize: 16, color: C.text },
  bottomNativeAdWrap: { alignSelf: 'stretch', paddingHorizontal: 20 },
  // 개인정보처리방침 창
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 500, minHeight: 320, borderWidth: 1, borderColor: C.line, borderRadius: 20, backgroundColor: C.cardAlt },
  modalHeader: { padding: 20, borderBottomWidth: 1, borderBottomColor: C.line },
  modalTitle: { fontSize: 19, fontWeight: '700', color: C.text, textAlign: 'center' },
  modalContent: { flex: 1, minHeight: 180 },
  modalContentContainer: { padding: 20, paddingBottom: 28 },
  privacySection: { marginBottom: 24 },
  privacySectionTitle: { fontSize: 16, fontWeight: '600', color: C.accent, marginBottom: 8 },
  privacyText: { fontSize: 14, lineHeight: 22, color: C.text },
  modalCloseButton: { margin: 20, marginTop: 12 },
});
