import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  Platform,
  Linking,
  Alert,
  AppState,
  FlatList,
  Animated,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { C } from '../theme';
import { Screen, AppHeader, IconButton, PillButton, GlowRing } from '../components/ui';
import { useLanguage } from '../contexts/LanguageContext';
import { addFavoriteWithGroup } from '../components/FavoriteGroupSheet';
import { translations } from '../locales/translations';
import { removeFavorite, getFavorites, initDatabase } from '../services/database';
import { noteUse } from '../services/usage';
import { openLinkDownWithFlag } from '../config/api';
import { normalizeYoutubeUrlInput, fetchVideoInfoByUrl } from '../services/searchService';
import { normalizeYoutubeNavigationUrl, stripNavigationTimestampBust } from '../utils/youtubeShare';
import InlineNativeAd from '../components/InlineNativeAd';

/**
 * youtube_down 앱 SearchScreen(저장/URL 가져오기) 레이아웃과 동일.
 * — 입력+가져오기 한 줄, 빈 화면 📺 펄스·공유·탭하여 클립보드, 결과는 세로 썸네일 카드+3버튼
 */
export default function ImportScreen({ navigation, route }) {
  const { currentLanguage } = useLanguage();
  const t = translations[currentLanguage] || translations.ko || {};
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [favorites, setFavorites] = useState(new Set());
  const lastProcessedUrl = useRef(null);
  const textInputRef = useRef(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  /** 언어 변경 시에도 handleSearchWithUrl 참조를 고정 → route effect가 공유 URL을 다시 fetch하지 않음 (youtube_down SearchScreen과 동일) */
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!route?.params?.url) {
      setQuery('');
    }
  }, []);

  useEffect(() => {
    initDatabase().catch(() => {});
  }, []);

  const loadFavoriteIds = useCallback(async () => {
    try {
      const favs = await getFavorites();
      setFavorites(new Set(favs.map((f) => f.id || f.video_id)));
    } catch (e) {
      console.warn('[ImportScreen] loadFavoriteIds', e);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFavoriteIds();
    }, [loadFavoriteIds])
  );

  useEffect(() => {
    if (results.length === 0 && !loading) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.08,
            duration: 1500,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1500,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }
    pulseAnim.setValue(1);
    return undefined;
  }, [results.length, loading, pulseAnim]);

  const handleSearchWithUrl = useCallback(
    async (url) => {
      if (!url || url.trim() === '') return;

      setLoading(true);
      setResults([]);

      let cleanUrl = normalizeYoutubeUrlInput(url);
      if (cleanUrl.startsWith('be.com/')) {
        cleanUrl = `https://www.youtu${cleanUrl}`;
      }
      cleanUrl = normalizeYoutubeNavigationUrl(cleanUrl);

      let videoId = null;
      const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\s?]+)/,
        /youtube\.com\/watch\?.*v=([^&\s?]+)/,
        /youtu\.be\/([^&\s?]+)/,
        /youtube\.com\/shorts\/([^&\s/?]+)/,
        /youtube\.com\/live\/([^&\s/?]+)/,
      ];
      for (const pattern of patterns) {
        const match = cleanUrl.match(pattern);
        if (match) {
          videoId = match[1].split('?')[0].split('&')[0];
          break;
        }
      }

      if (!videoId) {
        setLoading(false);
        const tr = tRef.current;
        Alert.alert(tr.error, tr.ytUrlError);
        return;
      }

      const normalizedUrl = `https://www.youtube.com/watch?v=${videoId}`;

      // 수동 가져오기에서 navigation.setParams를 쓰면 route effect가 processSharedUrl을 돌려
      // setLoading(false)·setResults([])로 첫 요청을 깨뜨릴 수 있음 → 여기서는 params 갱신 안 함.
      try {
        const result = await fetchVideoInfoByUrl(normalizedUrl, videoId);
        setResults([result]);
      } catch (e) {
        console.warn('[ImportScreen] fetchVideoInfoByUrl failed:', e?.message || e);
        setResults([
          {
            id: videoId,
            title: `Video (${videoId})`,
            url: normalizedUrl,
            thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
            author: '',
            authorUrl: '',
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const processSharedUrl = useCallback(
    (urlParam, timestamp, forceUpdate, forceReload) => {
      if (!urlParam) return;
      let sharedUrl = stripNavigationTimestampBust(urlParam.trim());
      const isNewShare = timestamp !== null && timestamp !== undefined;
      const shouldUpdate =
        forceUpdate || forceReload || isNewShare || lastProcessedUrl.current !== sharedUrl;
      if (!shouldUpdate) return;
      lastProcessedUrl.current = sharedUrl;

      if (forceReload) {
        setQuery('');
        setResults([]);
        setLoading(false);
      } else {
        setResults([]);
        setLoading(false);
      }

      sharedUrl = normalizeYoutubeNavigationUrl(sharedUrl);
      setQuery(sharedUrl);
      setTimeout(() => handleSearchWithUrl(sharedUrl), 100);
    },
    [handleSearchWithUrl]
  );

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      const urlParam = route?.params?.url;
      const timestamp = route?.params?.timestamp;
      const forceUpdate = route?.params?.forceUpdate;
      const forceReload = route?.params?.forceReload;
      if (urlParam) {
        setTimeout(() => processSharedUrl(urlParam, timestamp, forceUpdate, forceReload), 100);
      }
    });
    return unsub;
  }, [navigation, route?.params, processSharedUrl]);

  useEffect(() => {
    const urlParam = route?.params?.url;
    const timestamp = route?.params?.timestamp;
    const forceUpdate = route?.params?.forceUpdate;
    const forceReload = route?.params?.forceReload;
    if (urlParam) {
      const id = setTimeout(() => processSharedUrl(urlParam, timestamp, forceUpdate, forceReload), 50);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [route?.params?.url, route?.params?.timestamp, route?.params?.forceUpdate, route?.params?.forceReload, processSharedUrl]);

  useEffect(() => {
    let timeout;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        timeout = setTimeout(() => {
          const urlParam = route?.params?.url;
          const timestamp = route?.params?.timestamp;
          if (urlParam && lastProcessedUrl.current !== stripNavigationTimestampBust(urlParam.trim())) {
            processSharedUrl(urlParam, timestamp, true, false);
          }
        }, 300);
      }
    });
    return () => {
      sub.remove();
      if (timeout) clearTimeout(timeout);
    };
  }, [navigation, route?.params?.url, route?.params?.timestamp, processSharedUrl]);

  const handleSearch = () => {
    if (query.trim() === '') return;
    noteUse('link');
    handleSearchWithUrl(query);
  };

  const clearAll = () => {
    setQuery('');
    setResults([]);
    navigation.setParams({
      url: undefined,
      timestamp: undefined,
      forceUpdate: false,
      forceReload: false,
    });
    lastProcessedUrl.current = null;
  };

  const handlePasteFromClipboard = useCallback(async () => {
    try {
      const text = await Clipboard.getStringAsync();
      const trimmed = (text || '').trim();
      if (!trimmed) {
        Alert.alert(t.notice || t.error, t.importClipboardEmpty || '클립보드가 비어 있습니다.');
        return;
      }
      setQuery(trimmed);
      if (/(youtube\.com|youtu\.be)/i.test(trimmed)) {
        noteUse('link');
        setTimeout(() => handleSearchWithUrl(trimmed), 50);
      } else {
        textInputRef.current?.focus();
      }
    } catch (e) {
      console.warn('[ImportScreen] clipboard', e);
      Alert.alert(t.error, t.importClipboardError || '클립보드를 읽을 수 없습니다.');
    }
  }, [handleSearchWithUrl, t]);

  const openVideoApp = useCallback(async () => {
    try {
      if (Platform.OS === 'ios') {
        const canOpen = await Linking.canOpenURL('youtube://');
        if (canOpen) await Linking.openURL('youtube://');
        else await Linking.openURL('https://www.youtube.com');
      } else {
        const intentUrl =
          'intent://www.youtube.com/#Intent;scheme=https;package=com.google.android.youtube;end';
        try {
          await Linking.openURL(intentUrl);
        } catch {
          await Linking.openURL('https://www.youtube.com');
        }
      }
    } catch {
      try {
        await Linking.openURL('https://www.youtube.com');
      } catch {
        Alert.alert(t.error, t.cannotOpenVideo);
      }
    }
  }, [t]);

  const openVideoInYoutubeApp = useCallback(async (item) => {
    noteUse('listen');
    const videoUrl = item.url || `https://www.youtube.com/watch?v=${item.id}`;
    if (!videoUrl) {
      Alert.alert(t.error, t.videoUrlNotFound);
      return;
    }
    try {
      if (Platform.OS === 'android') {
        const videoId = videoUrl.match(/[?&]v=([^&]+)/)?.[1];
        if (videoId) {
          const appUrl = `vnd.youtube:${videoId}`;
          try {
            if (await Linking.canOpenURL(appUrl)) {
              await Linking.openURL(appUrl);
              return;
            }
          } catch {
            /* fall through */
          }
        }
      } else if (Platform.OS === 'ios') {
        const videoId = videoUrl.match(/[?&]v=([^&]+)/)?.[1];
        if (videoId) {
          const appUrl = `youtube://watch?v=${videoId}`;
          try {
            if (await Linking.canOpenURL(appUrl)) {
              await Linking.openURL(appUrl);
              return;
            }
          } catch {
            /* fall through */
          }
        }
      }
      await Linking.openURL(videoUrl);
    } catch (e) {
      console.error('[ImportScreen] openVideoInYoutubeApp', e);
      Alert.alert(t.error, t.cannotOpenVideo);
    }
  }, [t]);

  const handleViewDetails = (item) => {
    const videoUrl = item.id ? `https://www.youtube.com/watch?v=${item.id}` : item.url || '';
    openLinkDownWithFlag(videoUrl);
  };

  const handleAddFavorite = async (item) => {
    try {
      const isFav = favorites.has(item.id);
      if (isFav) {
        await removeFavorite(item.id);
        setFavorites((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      } else {
        const saved = await addFavoriteWithGroup({
          id: item.id,
          title: item.title,
          url: item.url,
          thumbnail: item.thumbnail,
          author: item.author,
          authorUrl: item.authorUrl || '',
        });
        if (!saved) return;
        setFavorites((prev) => new Set(prev).add(item.id));
      }
    } catch (e) {
      console.error('[ImportScreen] favorite', e);
      Alert.alert(t.error, t.favoriteSaveError);
    }
  };

  const handleRemoveResult = (item) => {
    setResults((prev) => prev.filter((r) => r.id !== item.id));
  };

  const renderVideoItem = ({ item }) => {
    const isFav = favorites.has(item.id);
    return (
      <TouchableOpacity
        style={styles.videoItem}
        onPress={() => openVideoInYoutubeApp(item)}
        activeOpacity={0.8}
      >
        {item.thumbnail ? (
          <Image source={{ uri: item.thumbnail }} style={styles.videoThumbnail} resizeMode="cover" />
        ) : (
          <View style={[styles.videoThumbnail, styles.videoThumbnailPlaceholder]}>
            <Ionicons name="videocam" size={48} color={C.sub} />
          </View>
        )}
        <IconButton icon="close" size={20} color="#fff" label={t.close} style={styles.removeResultButton} onPress={() => handleRemoveResult(item)} />
        <View style={styles.videoContent}>
          <Text style={styles.videoTitle} numberOfLines={2}>
            {item.title || 'Video'}
          </Text>
          {!!item.author && (
            <Text style={styles.videoChannel} numberOfLines={1}>
              {item.author}
            </Text>
          )}
          <View style={styles.buttonContainer}>
            <PillButton small primary icon="play" title={t.play} style={styles.flex1} onPress={() => openVideoInYoutubeApp(item)} />
            <PillButton small icon="open-outline" title={t.viewDetails} style={styles.flex1} onPress={() => handleViewDetails(item)} />
            <PillButton
              small
              icon={isFav ? 'star' : 'star-outline'}
              iconColor={isFav ? C.accent : undefined}
              title={isFav ? t.importFavoritedShort : t.addToFavorites}
              style={styles.flex1}
              onPress={() => handleAddFavorite(item)}
            />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const listEmpty = (
    <View style={styles.emptyStateWrapper}>
      <View style={styles.emptyStateHeader}>
        <TouchableOpacity onPress={openVideoApp} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t.importOpensYoutube}>
          <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
            <GlowRing size={188} border={4}>
              <Ionicons name="logo-youtube" size={62} color="#fff" />
              <Text style={styles.ringText} numberOfLines={1} adjustsFontSizeToFit>{t.getVideoHint}</Text>
            </GlowRing>
          </Animated.View>
        </TouchableOpacity>
        <Text style={styles.emptyText}>{t.importOpensYoutube}</Text>
      </View>
      <View style={styles.steps}>
        <View style={[styles.step, styles.stepLine]}>
          <Ionicons name="arrow-redo-outline" size={20} color={C.accent} />
          <Text style={styles.stepText}>{t.importShareStep}</Text>
        </View>
        <TouchableOpacity style={styles.step} onPress={handlePasteFromClipboard} activeOpacity={0.7} accessibilityRole="button">
          <Ionicons name="copy-outline" size={20} color={C.accent} />
          <Text style={styles.stepText}>{t.importPasteStep}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.emptyStateSpacer} />
      <InlineNativeAd flushHorizontal />
    </View>
  );

  return (
    <Screen>
      <AppHeader title={t.appTitle} onLogoPress={() => navigation.navigate('MusicRecognition')} />

      <View style={styles.searchSection}>
        <View style={styles.field}>
          <TouchableOpacity
            onPress={handlePasteFromClipboard}
            hitSlop={{ top: 14, bottom: 14, left: 14, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={t.importLinkIconPasteHint || t.importTapToPasteHint || '클립보드에서 URL 붙여넣기'}
          >
            <Ionicons name="link" size={20} color={C.sub} />
          </TouchableOpacity>
          <TextInput
            ref={textInputRef}
            style={styles.fieldInput}
            placeholder={t.videoUrlPlaceholder}
            placeholderTextColor={C.sub}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={handleSearch}
            returnKeyType="go"
            autoCapitalize="none"
            autoCorrect={false}
            multiline={false}
            scrollEnabled={false}
            selectTextOnFocus
            onFocus={() => {
              if (query && textInputRef.current) {
                setTimeout(() => {
                  textInputRef.current?.setNativeProps({
                    selection: { start: 0, end: query.length },
                  });
                }, 50);
              }
            }}
          />
          {query.length > 0 && (
            <IconButton icon="close" size={20} color={C.sub} label={t.importClearUrlA11y} onPress={clearAll} />
          )}
        </View>
        <PillButton primary title={t.getVideo} onPress={handleSearch} disabled={loading} style={{ marginTop: 10 }} />
      </View>

      <View style={styles.resultsContainer}>
        {loading ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={C.accent} />
            <Text style={styles.loadingText}>{t.loadingVideoInfo}</Text>
          </View>
        ) : (
          <FlatList
            data={results}
            renderItem={renderVideoItem}
            keyExtractor={(item, index) => `import-${item.id || index}`}
            removeClippedSubviews={false}
            ListEmptyComponent={listEmpty}
            ListHeaderComponent={results.length > 0 ? <Text style={styles.sectionTitle}>{t.importSectionTitle}</Text> : null}
            ListFooterComponent={results.length > 0 ? <InlineNativeAd flushHorizontal style={{ marginTop: 4 }} /> : null}
            contentContainerStyle={results.length === 0 ? styles.listContentEmpty : styles.listContent}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  searchSection: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8 },
  field: { flexDirection: 'row', alignItems: 'center', height: 54, paddingLeft: 14, paddingRight: 5, borderWidth: 1, borderColor: C.line, borderRadius: 16, backgroundColor: C.card },
  fieldInput: { flex: 1, fontSize: 16, color: C.text, paddingVertical: 0, paddingHorizontal: 10 },
  resultsContainer: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  loadingText: { marginTop: 16, fontSize: 16, color: C.sub },
  /** 결과 없을 때: 안내는 위쪽, 네이티브 광고는 아래쪽 (검색 빈 화면과 동일 패턴) */
  emptyStateWrapper: { flex: 1, width: '100%', paddingHorizontal: 20, paddingBottom: 16 },
  emptyStateHeader: { alignItems: 'center', paddingTop: 30 },
  emptyStateSpacer: { flex: 1, minHeight: 16 },
  ringText: { marginTop: 6, paddingHorizontal: 14, fontSize: 17, fontWeight: '700', color: C.text },
  emptyText: { fontSize: 20, fontWeight: '700', color: C.text, textAlign: 'center', marginTop: 28 },
  steps: { marginTop: 18, paddingHorizontal: 16, borderWidth: 1, borderColor: C.line, borderRadius: 18, backgroundColor: C.card },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8 },
  stepLine: { borderBottomWidth: 1, borderBottomColor: C.line },
  stepText: { flex: 1, fontSize: 14, lineHeight: 20, color: C.text },
  listContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  listContentEmpty: { flexGrow: 1 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: C.text, marginBottom: 12 },
  videoItem: { marginBottom: 16, borderWidth: 1, borderColor: C.line, borderRadius: 20, backgroundColor: C.card, overflow: 'hidden' },
  videoThumbnail: { width: '100%', aspectRatio: 16 / 9, backgroundColor: C.cardAlt },
  videoThumbnailPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  removeResultButton: { position: 'absolute', top: 8, right: 8, borderRadius: 22, backgroundColor: 'rgba(9,9,17,0.8)' },
  videoContent: { padding: 16 },
  videoTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: C.text },
  videoChannel: { fontSize: 13, color: C.sub, marginTop: 2 },
  buttonContainer: { flexDirection: 'row', gap: 8, marginTop: 14 },
});
