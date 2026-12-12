import { useQuery } from '@tanstack/react-query';
import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import * as Focus from '../../../modules/rally-focus';
import { formatDuration } from '@/core/timer';
import { rpc, supabase } from '@/lib/supabase';
import { Button, Card, EmptyState, ErrorNote, Field, Loading, Pill, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

interface ManifestPerson {
  user_id: string;
  name: string;
  goal: string | null;
  completed_goal: boolean;
  focus_seconds: number;
  clip_paths: string[];
  frames: number;
  phone_touched: boolean;
}
interface Manifest {
  lockin_id: string;
  room_id: string | null;
  room_name: string | null;
  sessions: number;
  starts_at: string;
  ends_at: string;
  focus_seconds: number;
  participants_total: number;
  people: ManifestPerson[];
}

type Stage = 'idle' | 'downloading' | 'composing' | 'done';

async function downloadClips(lockin: string, people: ManifestPerson[], onProgress: (n: number, total: number) => void) {
  const dir = new Directory(Paths.cache, `recap-${lockin}`);
  if (!dir.exists) dir.create({ intermediates: true });
  const total = people.reduce((s, p) => s + p.clip_paths.length, 0);
  let done = 0;
  const out: Record<string, string[]> = {};
  for (const p of people) {
    out[p.user_id] = [];
    for (const path of p.clip_paths) {
      const target = new File(dir, path.replace(/\//g, '_'));
      if (!target.exists) {
        const { data, error } = await supabase.storage.from('timelapses').createSignedUrl(path, 600);
        if (error || !data) throw new Error(`Couldn't fetch ${p.name}'s clip.`);
        await File.downloadFileAsync(data.signedUrl, target);
      }
      out[p.user_id].push(target.uri);
      onProgress(++done, total);
    }
  }
  return out;
}

export default function RecapScreen() {
  const { lockin } = useLocalSearchParams<{ lockin: string }>();
  const manifest = useQuery({
    queryKey: ['recap', lockin],
    enabled: !!lockin,
    queryFn: () => rpc<Manifest>('recap_manifest', { p_lockin: lockin }),
  });
  const [stage, setStage] = useState<Stage>('idle');
  const [progress, setProgress] = useState('');
  const [hook, setHook] = useState<string | null>(null);
  const [video, setVideo] = useState<{ uri: string; seconds: number } | null>(null);
  const [saved, setSaved] = useState(false);

  if (manifest.isLoading) return <Screen dark><Loading dark /></Screen>;
  if (manifest.error) {
    return (
      <Screen dark>
        <Button title="Close" kind="nightGhost" onPress={() => router.back()} style={{ alignSelf: 'flex-start', minHeight: 40 }} />
        <ErrorNote dark message={manifest.error instanceof Error ? manifest.error.message : "Couldn't load this recap."} onRetry={() => manifest.refetch()} />
      </Screen>
    );
  }
  const m = manifest.data!;
  const people = m.people.slice(0, 6);
  const subject = m.room_name ?? 'Solo';
  const hookText = hook ?? Focus.defaultHook(people.length, m.room_name ?? '');
  const offCamera = Math.max(0, m.participants_total - m.people.length);
  const lines = Focus.endCardLines({
    focusSeconds: m.focus_seconds,
    people: m.participants_total,
    sessions: m.sessions,
    phonesTouched: m.people.filter((p) => p.phone_touched).length,
    offCamera,
  });

  async function make() {
    try {
      setStage('downloading');
      const uris = await downloadClips(m.lockin_id, people, (n, t) => setProgress(`Downloading clips ${n}/${t}`));
      setStage('composing');
      setProgress('Putting it together…');
      const res = await Focus.composeRecap({
        tiles: people.map((p) => ({ name: p.name.split(' ')[0], frames: p.frames, clipUris: uris[p.user_id], goal: p.goal ?? '', completedGoal: p.completed_goal })),
        hook: hookText,
        focusSeconds: m.focus_seconds,
        endCardLines: lines,
        offCameraCount: offCamera,
      });
      setVideo({ uri: res.fileUri, seconds: res.durationSeconds });
      setStage('done');
      rpc('log_recap', { p_lockin: m.lockin_id, p_people: people.length, p_focus_seconds: m.focus_seconds }).catch(() => {});
    } catch (e) {
      setStage('idle');
      Alert.alert("Recap didn't finish", e instanceof Error ? e.message : undefined);
    }
  }

  async function save() {
    if (!video) return;
    const perm = await MediaLibrary.requestPermissionsAsync(true);
    if (!perm.granted) return Alert.alert('Photos access is off', 'Allow Rally to add to Photos in Settings to save recaps.');
    try {
      await MediaLibrary.Asset.create(video.uri);
      setSaved(true);
      rpc('log_recap', { p_lockin: m.lockin_id, p_people: people.length, p_focus_seconds: m.focus_seconds, p_shared_to: 'photos' }).catch(() => {});
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error ? e.message : undefined);
    }
  }

  async function share() {
    if (!video) return;
    if (!(await Sharing.isAvailableAsync())) return Alert.alert('Sharing is not available on this device.');
    await Sharing.shareAsync(video.uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4', dialogTitle: Focus.defaultCaption(people.length, m.room_name ?? '', m.focus_seconds, video.seconds) });
    rpc('log_recap', { p_lockin: m.lockin_id, p_people: people.length, p_focus_seconds: m.focus_seconds, p_shared_to: 'share_sheet' }).catch(() => {});
  }

  const busy = stage === 'downloading' || stage === 'composing';

  return (
    <Screen dark edges={['top', 'bottom']}>
      <Button title="Close" kind="nightGhost" onPress={() => router.back()} style={{ alignSelf: 'flex-start', minHeight: 40 }} />
      <T v="title" color={colors.nightText}>Recap</T>
      <T color={colors.nightMuted}>
        {subject} · {m.sessions} {m.sessions === 1 ? 'session' : 'sessions'} · {formatDuration(m.focus_seconds)}
      </T>

      {people.length === 0 ? (
        <EmptyState dark title="No clips to use." body="Nobody filmed this lock-in, or the people who did have turned off appearing in recaps. Turn on Film before your next session." />
      ) : !Focus.isAvailable() ? (
        <EmptyState dark title="Recaps are made on iPhone." body="Open Rally on your iPhone to build this video." />
      ) : (
        <>
          <Card tone="night" style={{ gap: 8 }}>
            <T v="caption" color={colors.nightMuted}>In the video</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {people.map((p) => (
                <Pill key={p.user_id} label={p.name} bg={colors.nightRaised} fg={colors.nightText} dot={p.completed_goal ? colors.sage : undefined} />
              ))}
            </View>
            {m.people.length > 6 ? <T v="caption" color={colors.nightMuted}>Recaps fit six people; the first six are shown.</T> : null}
            {offCamera > 0 ? <T v="caption" color={colors.nightMuted}>+{offCamera} studied off-camera</T> : null}
          </Card>
          <Field dark label="Opening line" value={hookText} onChangeText={setHook} maxLength={60} editable={!busy && stage !== 'done'} />
          {lines.map((l) => (
            <T key={l} v="caption" color={colors.nightMuted}>{l}</T>
          ))}

          {stage === 'done' && video ? (
            <>
              <Card tone="night">
                <T color={colors.nightText}>Your {Math.round(video.seconds)}-second recap is ready.</T>
              </Card>
              <Button title="Share" kind="light" onPress={share} />
              <Button title={saved ? 'Saved to Photos' : 'Save to Photos'} kind="nightGhost" disabled={saved} onPress={save} />
            </>
          ) : (
            <>
              <Button title={busy ? progress : 'Make recap'} kind="light" loading={busy} onPress={make} />
              <T v="caption" color={colors.nightMuted}>Built on your phone. Clips are only visible to people in the session and are deleted after 7 days.</T>
            </>
          )}
        </>
      )}
    </Screen>
  );
}
