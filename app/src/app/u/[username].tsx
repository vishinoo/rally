import { Redirect, useLocalSearchParams } from 'expo-router';

/** Friend link https://rally.app/u/<username> opens that profile. */
export default function FriendLink() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <Redirect href={`/profile/${username}`} />;
}
