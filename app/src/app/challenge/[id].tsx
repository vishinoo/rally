import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { FORMAT_LABELS, METRIC_LABELS, VERIFICATION_LABELS } from '@/core/schemas';
import { fraction, isMeasured, progressLabel, signedPoints, targetLabel } from '@/core/stakes';
import { useUserId } from '@/lib/auth';
import { qk, useChallenge, useChallengeBoard, type SubmissionWithVotes } from '@/lib/queries';
import { pickImage, proofSignedUrl, uploadProof } from '@/lib/storage';
import { rpc } from '@/lib/supabase';
import { useNow } from '@/lib/use-now';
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
  const [logAmount, setLogAmount] = useState('');
  const c = q.data?.challenge;
  const me = c?.participants.find((p) => p.user_id === uid);
  const board = useChallengeBoard(id, !!c);
  const now = useNow(30_000);

  if (q.isLoading) return <Loading />;
  if (q.error || !c) return <Screen><ErrorNote message="This challenge isn't available." onRetry={() => router.back()} /></Screen>;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: qk.challenge(id) });
    qc.invalidateQueries({ queryKey: qk.challenges });
    qc.invalidateQueries({ queryKey: qk.pointsSummary });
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
  const measured = isMeasured(c.metric);
  const rows = board.data ?? [];
  const mine = rows.find((r) => r.user_id === uid);
  const counted = c.metric === 'count';
  const reachedCount = counted && mine != null && Number(mine.progress ?? 0) >= Number(c.target ?? Infinity);
  // Measured challenges settle on their own; counted ones finish once you hit the target.
  const canSubmit = c.status === 'open' && me?.status === 'accepted' && !pending && !measured && (!counted || reachedCount);
  const open = c.status === 'open' && Date.parse(c.deadline) > now;
  const committed = c.participants.filter((p) => p.status === 'accepted' || p.status === 'completed' || p.status === 'failed').length;
  const stakeText = c.at_stake && c.reward_points > 0 ? `${c.reward_points} pts at stake each` : 'Just for fun';
  const nameFor = (userId: string) => {
    if (userId === uid) return 'You';
    const p = c.participants.find((x) => x.user_id === userId);
    return p ? nameOf(p.profile) : 'Someone';
  };
  const logProgress = () => {
    const amount = Number(logAmount.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('Enter a number above 0');
    run(() => rpc('log_challenge_progress', { p_challenge: c.id, p_amount: amount, p_note: '' }), () => setLogAmount(''));
  };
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
        <Pill label={stakeText} bg={colors.forest} fg={colors.paper} />
        <Pill label={targetLabel(c.metric, c.target, c.unit)} />
        {measured ? <Pill label="Measured by Rally" /> : <Pill label={VERIFICATION_LABELS[c.verification]} />}
        {!measured && !counted ? <Pill label={METRIC_LABELS[c.metric]} /> : null}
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

      {c.at_stake && c.reward_points > 0 ? (
        <T v="caption" color={colors.muted}>
          {committed} {committed === 1 ? 'person' : 'people'} committed · {committed * c.reward_points} pts on the table. Finish: +{c.reward_points}. Miss it: −{c.reward_points}.
        </T>
      ) : null}
      {me?.status === 'invited' && c.at_stake && c.reward_points > 0 ? (
        <T v="caption" color={colors.brass}>Accepting puts {c.reward_points} of your points at stake.</T>
      ) : null}

      <T v="heading">Board</T>
      <Card style={{ paddingVertical: 4 }}>
        {(rows.length ? rows : c.participants.filter((p) => p.status !== 'declined').map((p) => ({ user_id: p.user_id, status: p.status, progress: null, required: c.target, points_delta: null }))).map((r, i) => {
          const p = c.participants.find((x) => x.user_id === r.user_id);
          return (
            <View key={r.user_id} style={{ paddingVertical: 10, gap: 6 }}>
              {i ? <Divider /> : null}
              <Row>
                <Avatar id={r.user_id} name={p ? nameOf(p.profile) : ''} path={p?.profile.avatar_path} size={34} />
                <View style={{ flex: 1 }}>
                  <T v="label">{nameFor(r.user_id)}</T>
                  {c.metric !== 'manual' && r.status !== 'invited' ? (
                    <T v="caption" color={colors.muted}>{progressLabel(c.metric, r.progress, r.required, c.unit)}</T>
                  ) : null}
                </View>
                {r.points_delta ? (
                  <T v="label" color={r.points_delta > 0 ? colors.forest : colors.danger}>{signedPoints(r.points_delta)}</T>
                ) : (
                  <T v="caption" color={r.status === 'completed' ? colors.forest : r.status === 'failed' ? colors.danger : colors.muted}>
                    {r.status === 'completed' ? 'Won' : r.status === 'failed' ? 'Missed' : r.status === 'invited' ? 'Invited' : 'In progress'}
                  </T>
                )}
              </Row>
              {c.metric !== 'manual' && r.status !== 'invited' ? <ProgressBar value={fraction(r.progress, r.required)} /> : null}
            </View>
          );
        })}
      </Card>
      {c.metric === 'daily_minutes' ? <T v="caption" color={colors.faint}>Days that hit {targetLabel('focus_minutes', c.target)}, out of the days so far.</T> : null}
      {measured ? <T v="caption" color={colors.faint}>From finished focus sessions since the challenge started. Settles by itself.</T> : null}

      {counted && me?.status === 'accepted' && open ? (
        <Card style={{ gap: 10 }}>
          <T v="label">Log {c.unit || 'progress'}</T>
          <Row gap={8}>
            <View style={{ flex: 1 }}>
              <Field label={`How many ${c.unit || ''}?`.trim()} keyboardType="decimal-pad" value={logAmount} onChangeText={setLogAmount} />
            </View>
            <Button title="Add" loading={busy} style={{ alignSelf: 'flex-end' }} onPress={logProgress} />
          </Row>
          <T v="caption" color={colors.muted}>Everyone in the challenge sees each log.</T>
        </Card>
      ) : null}

      {canSubmit ? (
        <Card style={{ gap: 12 }}>
          <T v="heading">{counted ? 'You hit the target' : 'Submit your result'}</T>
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
