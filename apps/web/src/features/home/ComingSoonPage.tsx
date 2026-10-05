import { useLocation } from 'react-router-dom';
import { BuddyAvatar } from '../../components/BuddyAvatar.tsx';
import { useAuthStore } from '../../lib/api.ts';
export function ComingSoonPage() {
  const location = useLocation();
  const buddy = useAuthStore((state) => state.me?.companion);
  return (
    <main className="app-page min-h-svh justify-center">
      <h1 className="text-3xl font-bold">
        {location.pathname === '/khel' ? 'Khel' : 'Parivaar'}
      </h1>
      <BuddyAvatar type={buddy?.buddyType} name={buddy?.buddyName} size={120} />
      <p>{buddy?.buddyName} is getting this ready for you. Coming soon!</p>
    </main>
  );
}
