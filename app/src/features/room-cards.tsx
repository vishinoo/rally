import { View } from 'react-native';

import { formatClock, phaseOf, remainingMs } from '@/core/timer';
import { useNow } from '@/lib/use-now';
import type { RoomWithMeta } from '@/lib/queries';
import { nameOf } from '@/lib/types';
import { AvatarStack, Card, Pill, Row, T } from '@/ui/kit';
import { colors, roomThemes } from '@/ui/theme';

export function LiveRoomCard({ room, onPress }: { room: RoomWithMeta; onPress: () => void }) {
  const now = useNow(1000);
  const theme = roomThemes[(room.theme as keyof typeof roomThemes) ?? 'library'] ?? roomThemes.library;
  const s = room.live;
  const phase = s ? phaseOf(s, now) : 'done';
  const left = s ? formatClock(remainingMs(s, now)) : '';
  const names = room.members.slice(0, 3).map((m) => nameOf(m).split(' ')[0]);
  return (
    <Card tone="dark" style={{ backgroundColor: theme.bg, borderRadius: 26, padding: 20 }} onPress={onPress} accessibilityLabel={`Open ${room.name}`}>
      <Row style={{ justifyContent: 'space-between' }}>
        {s ? (
          <Pill
            label={phase === 'focus' ? `Live · ${left} left` : phase === 'break' ? `Break · ${left}` : 'Session ended'}
            bg={phase === 'break' ? colors.cream : '#2C3A2F'}
            fg={phase === 'break' ? colors.ink : colors.sage}
            dot={phase === 'focus' ? colors.studying : undefined}
          />
        ) : (
          <Pill label="Quiet" />
        )}
        <T v="caption" color={theme.sub}>{room.visibility === 'public' ? 'Public' : 'Private'}</T>
      </Row>
      <T v="title" color={theme.fg} style={{ fontSize: 30, marginTop: 12 }}>{room.name}</T>
      <T v="caption" color={theme.sub}>{names.length ? `${names.join(', ')}${room.members.length > 3 ? ' and others' : ''}` : 'Just you so far'}</T>
      <Row style={{ justifyContent: 'space-between', marginTop: 16 }}>
        <AvatarStack people={room.members.map((m) => ({ id: m.id, name: nameOf(m), path: m.avatar_path }))} backdrop={theme.bg} />
        <View style={{ backgroundColor: colors.paper, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 99 }}>
          <T v="label" style={{ fontFamily: 'Inter_600SemiBold' }}>{phase === 'focus' ? 'Join session' : 'Open'}</T>
        </View>
      </Row>
    </Card>
  );
}
