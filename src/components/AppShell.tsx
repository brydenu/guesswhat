import type { ReactNode } from 'react';
import FooterHealthBar from './FooterHealthBar';
import InviteToast from './InviteToast';
import Navbar from './Navbar';

interface AppShellProps {
  children: ReactNode;
  immersive?: boolean;
}

export default function AppShell({ children, immersive = false }: AppShellProps) {
  if (immersive) {
    return (
      <div className="min-h-screen flex flex-col">
        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-3 sm:px-5 sm:py-4">
          {children}
        </main>
        <InviteToast />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
      <FooterHealthBar />
      <InviteToast />
    </div>
  );
}
