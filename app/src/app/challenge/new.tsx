import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Alert, View } from 'react-native';

import {
  CHALLENGE_FORMATS,
  CHALLENGE_METRICS,
  createChallengeSchema,
  FORMAT_LABELS,
  METRIC_LABELS,
  VERIFICATION_LABELS,
  VERIFICATION_METHODS,
  type CreateChallengeInput,
} from '@/core/schemas';
import { qk, useCategories, useFriendships, useMyRooms } from '@/lib/queries';
import { rpc } from '@/lib/supabase';
import type { Challenge } from '@/lib/types';
import { nameOf } from '@/lib/types';
import { Button, Chip, Field, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

const TEMPLATES: { title: string; category: string; metric: CreateChallengeInput['metric']; target?: number; format: CreateChallengeInput['format']; verification: CreateChallengeInput['verification'] }[] = [
  { title: 'Study for 15 hours this week', category: 'focus_time', metric: 'focus_minutes', target: 900, format: 'head_to_head', verification: 'self' },
  { title: 'Attend five focus sessions', category: 'sessions', metric: 'sessions', target: 5, format: 'weekly', verification: 'self' },
  { title: 'Finish 100 pages this week', category: 'reading', metric: 'manual', format: 'group', verification: 'vote' },
  { title: 'Complete three assignments', category: 'assignments', metric: 'manual', format: 'individual', verification: 'written' },
  { title: 'Score above 85% on the next test', category: 'exams', metric: 'manual', format: 'individual', verification: 'image' },
  { title: 'Seven-day study streak', category: 'streaks', metric: 'streak_days', target: 7, format: 'streak', verification: 'self' },
];

function deadlineIso(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

export default function NewChallenge() {
  const { friend, room } = useLocalSearchParams<{ friend?: string; room?: string }>();
  const qc = useQueryClient();
  const categories = useCategories();
  const friends = useFriendships();
  const rooms = useMyRooms();
  const { control, handleSubmit, setValue, formState } = useForm<CreateChallengeInput>({
    resolver: zodResolver(createChallengeSchema) as never,
    defaultValues: {
      title: '',
      description: '',
      category: 'other',
      format: friend ? 'head_to_head' : 'individual',
      metric: 'manual',
      target: undefined,
      deadlineDays: 7,
      reward_points: 100,
      verification: 'self',
      vote_threshold: 2,
      invitees: friend ? [friend] : [],
      room_id: room ?? null,
    },
  });
  const v = useWatch({ control });
  const invitees = useWatch({ control, name: 'invitees' }) ?? [];

  const submit = handleSubmit(async (x) => {
    try {
      const c = await rpc<Challenge>('create_challenge', {
        p_title: x.title,
        p_description: x.description,
        p_category: x.category,
        p_format: x.format,
        p_metric: x.metric,
        p_target: x.metric === 'manual' ? null : x.target,
        p_deadline: deadlineIso(x.deadlineDays),
        p_reward_points: x.reward_points,
        p_verification: x.verification,
        p_vote_threshold: x.vote_threshold,
        p_room: x.room_id,
        p_invitees: x.invitees,
      });
      qc.invalidateQueries({ queryKey: qk.challenges });
      router.dismiss();
      router.push(`/challenge/${c.id}`);
    } catch (e) {
      Alert.alert('Could not create challenge', (e as Error).message);
    }
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <T v="title" style={{ marginTop: 8 }}>New challenge</T>
      <T v="caption" color={colors.muted}>Start from an idea</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TEMPLATES.map((t) => (
          <Chip
            key={t.title}
            label={t.title}
            selected={v.title === t.title}
            onPress={() => {
              setValue('title', t.title);
              setValue('category', t.category);
              setValue('metric', t.metric);
              setValue('target', t.target);
              setValue('format', t.format);
              setValue('verification', t.verification);
            }}
          />
        ))}
      </View>
      <Controller control={control} name="title" render={({ field, fieldState }) => <Field label="Title" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} maxLength={100} />} />
      <Controller control={control} name="description" render={({ field }) => <Field label="Details (optional)" value={field.value} onChangeText={field.onChange} multiline maxLength={1000} />} />

      <Section label="Category">
        {(categories.data ?? []).map((c) => (
          <Chip key={c.slug} label={c.name} selected={v.category === c.slug} onPress={() => setValue('category', c.slug)} />
        ))}
      </Section>
      <Section label="Format">
        {CHALLENGE_FORMATS.map((f) => (
          <Chip key={f} label={FORMAT_LABELS[f]} selected={v.format === f} onPress={() => setValue('format', f)} />
        ))}
      </Section>
      <Section label="How progress is measured">
        {CHALLENGE_METRICS.map((m) => (
          <Chip key={m} label={METRIC_LABELS[m]} selected={v.metric === m} onPress={() => setValue('metric', m)} />
        ))}
      </Section>
      {v.metric !== 'manual' ? (
        <Controller
          control={control}
          name="target"
          render={({ field, fieldState }) => (
            <Field
              label={v.metric === 'focus_minutes' ? 'Target (minutes)' : v.metric === 'sessions' ? 'Target (sessions)' : 'Target (days)'}
              keyboardType="number-pad"
              value={field.value ? String(field.value) : ''}
              onChangeText={(t) => field.onChange(t ? Number(t) : undefined)}
              error={fieldState.error?.message}
            />
          )}
        />
      ) : null}
      <Section label="Verification">
        {VERIFICATION_METHODS.map((m) => (
          <Chip key={m} label={VERIFICATION_LABELS[m]} selected={v.verification === m} onPress={() => setValue('verification', m)} />
        ))}
      </Section>
      {v.verification === 'vote' ? (
        <Controller
          control={control}
          name="vote_threshold"
          render={({ field }) => (
            <Field label="Approvals needed" keyboardType="number-pad" value={String(field.value)} onChangeText={(t) => field.onChange(Number(t) || 1)} />
          )}
        />
      ) : null}
      <T v="caption" color={colors.muted}>
        {v.metric !== 'manual'
          ? 'Rally checks the target from finished sessions. Nobody can fake it.'
          : v.verification === 'vote'
            ? 'Participants vote once each. The creator can’t override the result.'
            : 'Proof is shown to the group. Photos are evidence, not automatic proof.'}
      </T>

      <Row2>
        <Controller control={control} name="deadlineDays" render={({ field }) => <Field label="Days to finish" keyboardType="number-pad" value={String(field.value)} onChangeText={(t) => field.onChange(Number(t) || 1)} />} />
        <Controller control={control} name="reward_points" render={({ field, fieldState }) => <Field label="Reward points" keyboardType="number-pad" value={String(field.value)} onChangeText={(t) => field.onChange(Number(t) || 0)} error={fieldState.error?.message} />} />
      </Row2>

      <Section label="Challenge friends">
        {(friends.data?.friends ?? []).length === 0 ? <T v="caption" color={colors.muted}>Add friends to challenge them.</T> : null}
        {(friends.data?.friends ?? []).map((f) => (
          <Chip
            key={f.id}
            label={nameOf(f)}
            selected={invitees.includes(f.id)}
            onPress={() => setValue('invitees', invitees.includes(f.id) ? invitees.filter((x) => x !== f.id) : [...invitees, f.id], { shouldValidate: formState.isSubmitted })}
          />
        ))}
      </Section>
      {formState.errors.invitees ? <T v="caption" color={colors.danger}>{formState.errors.invitees.message}</T> : null}
      <Section label="Share with a room (optional)">
        <Chip label="No room" selected={!v.room_id} onPress={() => setValue('room_id', null)} />
        {(rooms.data ?? []).map((r) => (
          <Chip key={r.id} label={r.name} selected={v.room_id === r.id} onPress={() => setValue('room_id', r.id)} />
        ))}
      </Section>
      <Button title="Create challenge" loading={formState.isSubmitting} onPress={() => submit()} />
      <T v="caption" color={colors.faint} style={{ textAlign: 'center' }}>Points have no cash value. No money, ever.</T>
    </Screen>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <T v="caption" color={colors.muted}>{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}

function Row2({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 10 }}>{Array.isArray(children) ? children.map((c, i) => <View key={i} style={{ flex: 1 }}>{c}</View>) : children}</View>;
}
