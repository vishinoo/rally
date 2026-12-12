import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { FORMAT_LABELS, METRIC_LABELS, VERIFICATION_LABELS } from '@/core/schemas';
import { useUserId } from '@/lib/auth';
import { qk, useChallenge, useChallengeProgress, type SubmissionWithVotes } from '@/lib/queries';
import { pickImage, proofSignedUrl, uploadProof } from '@/lib/storage';
import { rpc } from '@/lib/supabase';
import { nameOf } from '@/lib/types';
import { Avatar, Button, Card, Divider, ErrorNote, Field, Loading, Pill, ProgressBar, Row, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';
import { daysLeft } from '../(tabs)/challenges';

export default function ChallengeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const uid = useUserId();
  const qc = useQueryClient();
  const q = useChallenge(id);
  const [body, setBody] = useState('');
  const [image, setImage] = useState<Awaited<ReturnType<typeof pickImage>>>(null);
  const [busy, setBusy] = useState(false);
  const c = q.data?.challenge;
  const me = c?.participants.find((p) => p.user_id === uid);
  const progress = useChallengeProgress(id, uid, !!c && c.metric !== 'manual' && me?.status === 'accepted');

  if (q.isLoading) return <Loading />;
  if (q.error || !c) return <Screen><ErrorNote message="This challenge isn't available." onRetry={() => router.back()} /></Screen>;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: qk.challenge(id) });
    qc.invalidateQueries({ queryKey: qk.challenges });
  };
  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      refresh();
      after?.();
    } catch (e) {
      Alert.alert('Something went wrong', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pending = q.data!.submissions.find((s) => s.user_id === uid && s.verdict === 'pending');
  const canSubmit = c.status === 'open' && me?.status === 'accepted' && !pending;
  const needsImage = c.verification === 'image';
  const needsText = c.verification === 'written';

  const submit = () =>
    run(async () => {
      let path: string | null = null;
      if (image) path = await uploadProof(c.id, uid, image);
      await rpc('submit_challenge_proof', { p_challenge: c.id, p_body: body, p_image_path: path });
    }, () => {
      setBody('');
      setImage(null);
    });

  return (
    <Screen>
      <Row>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T v="label" color={colors.forest}>‹ Back</T>
        </Pressable>
      </Row>
      <T v="caption" color={colors.muted}>{c.category?.name} · {FORMAT_LABELS[c.format]} · {c.status === 'open' ? daysLeft(c.deadline) : c.status}</T>
      <T v="title">{c.title}</T>
      {c.description ? <T color={colors.ink2}>{c.description}</T> : null}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Pill label={`${c.reward_points} points`} bg={colors.forest} fg={colors.paper} />
        <Pill label={VERIFICATION_LABELS[c.verification]} />
        <Pill label={METRIC_LABELS[c.metric]} />
        {c.verification === 'vote' ? <Pill label={`${c.vote_threshold} approvals needed`} /> : null}
      </Row>
      <T v="caption" color={colors.muted}>Created by {c.creator_id === uid ? 'you' : nameOf(c.creator)}</T>

      {me?.status === 'invited' && c.status === 'open' ? (
        <Card tone="sunk" style={{ gap: 10 }}>
          <T v="label">{nameOf(c.creator)} challenged you.</T>
          <Row gap={8}>
            <Button title="Accept" style={{ flex: 1 }} loading={busy} onPress={() => run(() => rpc('respond_challenge', { p_challenge: c.id, p_accept: true }))} />
            <Button title="Decline" kind="ghost" style={{ flex: 1 }} onPress={() => run(() => rpc('respond_challenge', { p_challenge: c.id, p_accept: false }))} />
          </Row>
        </Card>
      ) : null}
      {!me && c.room_id && c.status === 'open' && (c.format === 'group' || c.format === 'weekly' || c.format === 'streak') ? (
        <Button title="Join this challenge" loading={busy} onPress={() => run(() => rpc('join_challenge', { p_challenge: c.id }))} />
      ) : null}

      {c.metric !== 'manual' && me?.status === 'accepted' ? (
        <Card style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="label">Your progress</T>
            <T v="caption" color={colors.muted}>{Math.floor(progress.data ?? 0)} / {c.target}</T>
          </Row>
          <ProgressBar value={(progress.data ?? 0) / Number(c.target ?? 1)} />
          <T v="caption" color={colors.muted}>Measured from your finished focus sessions since the start.</T>
        </Card>
      ) : null}

      <T v="heading">Participants</T>
      <Card style={{ paddingVertical: 4 }}>
        {c.participants.map((p, i) => (
          <View key={p.user_id}>
            {i ? <Divider /> : null}
            <Row style={{ paddingVertical: 10 }}>
              <Avatar id={p.user_id} name={nameOf(p.profile)} path={p.profile.avatar_path} size={34} />
              <T v="label" style={{ flex: 1 }}>{p.user_id === uid ? 'You' : nameOf(p.profile)}</T>
              <T v="caption" color={p.status === 'completed' ? colors.forest : colors.muted}>{p.status}</T>
            </Row>
          </View>
        ))}
      </Card>

      {canSubmit ? (
        <Card style={{ gap: 12 }}>
          <T v="heading">{c.metric !== 'manual' ? 'Claim completion' : 'Submit your result'}</T>
          {c.metric !== 'manual' ? (
            <T v="caption" color={colors.muted}>Rally checks your measured progress against the target when you submit.</T>
          ) : null}
          <Field label={needsText ? 'What did you do? (required)' : 'Note (optional)'} value={body} onChangeText={setBody} multiline maxLength={1000} />
          {image ? <Image source={{ uri: image.uri }} style={{ height: 180, borderRadius: 14 }} contentFit="cover" /> : null}
          <Button title={image ? 'Change photo' : needsImage ? 'Add a photo (required)' : 'Add a photo'} kind="secondary" onPress={async () => setImage(await pickImage())} />
          <Button title={c.verification === 'vote' ? 'Submit for a vote' : 'Mark complete'} loading={busy} disabled={(needsImage && !image) || (needsText && body.trim().length < 3)} onPress={submit} />
        </Card>
      ) : null}

      {q.data!.submissions.length ? <T v="heading">Submissions</T> : null}
      {q.data!.submissions.map((s) => (
        <Submission key={s.id} s={s} uid={uid} threshold={c.vote_threshold} byVote={c.verification === 'vote'} busy={busy} onVote={(approve) => run(() => rpc('cast_vote', { p_submission: s.id, p_approve: approve }))} />
      ))}

      {c.creator_id === uid && c.status === 'open' ? (
        <Button
          title="Cancel challenge"
          kind="danger"
          onPress={() =>
            Alert.alert('Cancel this challenge?', 'Only possible before anyone completes it.', [
              { text: 'Keep it', style: 'cancel' },
              { text: 'Cancel challenge', style: 'destructive', onPress: () => run(() => rpc('cancel_challenge', { p_challenge: c.id })) },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}

function Submission({ s, uid, threshold, byVote, busy, onVote }: { s: SubmissionWithVotes; uid: string; threshold: number; byVote: boolean; busy: boolean; onVote: (a: boolean) => void }) {
  const img = useQuery({ queryKey: ['proof', s.image_path], enabled: !!s.image_path, queryFn: () => proofSignedUrl(s.image_path!) });
  const approvals = s.votes.filter((v) => v.approve).length;
  const rejections = s.votes.length - approvals;
  const myVote = s.votes.find((v) => v.voter_id === uid);
  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label">{s.user_id === uid ? 'You' : nameOf(s.profile)}</T>
        <Pill
          label={s.verdict === 'approved' ? 'Approved' : s.verdict === 'rejected' ? 'Not approved' : 'Waiting for votes'}
          bg={s.verdict === 'approved' ? colors.sage : s.verdict === 'rejected' ? '#F1D9D5' : colors.paper2}
        />
      </Row>
      {s.body ? <T color={colors.ink2}>“{s.body}”</T> : null}
      {img.data ? <Image source={{ uri: img.data }} style={{ height: 200, borderRadius: 14 }} contentFit="cover" accessibilityLabel="Proof photo" /> : null}
      {s.image_path ? <T v="caption" color={colors.faint}>A photo is evidence, not automatic proof.</T> : null}
      {byVote ? (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="caption" color={colors.muted}>{approvals} approve · {rejections} not yet</T>
            <T v="caption" color={colors.muted}>needs {threshold}</T>
          </Row>
          <ProgressBar value={approvals / threshold} />
          {s.verdict === 'pending' && s.user_id !== uid && !myVote ? (
            <Row gap={8}>
              <Button title="Approve" style={{ flex: 1 }} loading={busy} onPress={() => onVote(true)} />
              <Button title="Not yet" kind="ghost" style={{ flex: 1 }} onPress={() => onVote(false)} />
            </Row>
          ) : myVote ? (
            <T v="caption" color={colors.forest}>You voted {myVote.approve ? 'approve' : 'not yet'}. One vote per person; it can’t be changed.</T>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
