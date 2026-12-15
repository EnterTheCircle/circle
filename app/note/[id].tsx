import { Redirect, useLocalSearchParams } from 'expo-router';

/** Legacy deep-link → Pulse */
export default function NoteRedirect() {
  const params = useLocalSearchParams<{ id: string; peerId?: string; introId?: string }>();
  return (
    <Redirect
      href={{
        pathname: '/pulse/[id]',
        params: {
          id: params.id || 'new',
          ...(params.peerId ? { peerId: params.peerId } : {}),
          ...(params.introId ? { introId: params.introId } : {}),
        },
      }}
    />
  );
}
