import type { ReactNode } from 'react';
import InviteToast from './InviteToast';
import Navbar from './Navbar';

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
      <InviteToast />
    </div>
  );
}
