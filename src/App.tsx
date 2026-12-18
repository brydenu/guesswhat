import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell';
import DirectMessagesDrawer from './components/DirectMessagesDrawer';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './contexts/AuthContext';
import { RealtimeNotificationsProvider } from './contexts/RealtimeNotificationsContext';
import { ThemeProvider } from './contexts/ThemeContext';
import AuthCallbackPage from './pages/AuthCallbackPage';
import AuthPage from './pages/AuthPage';
import BoardDetailPage from './pages/BoardDetailPage';
import BoardEditorPage from './pages/BoardEditorPage';
import BoardsPage from './pages/BoardsPage';
import CreateMatchWizardPage from './pages/CreateMatchWizardPage';
import FriendsPage from './pages/FriendsPage';
import HomePage from './pages/HomePage';
import LibraryPage from './pages/LibraryPage';
import OnboardingPage from './pages/OnboardingPage';
import PlayPage from './pages/PlayPage';
import ProfilePage from './pages/ProfilePage';
import RoomPage from './pages/RoomPage';
import StatsPage from './pages/StatsPage';

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <RealtimeNotificationsProvider>
          <Routes>
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route
              path="/onboarding"
              element={
                <ProtectedRoute allowWithoutUsername>
                  <OnboardingPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/"
              element={
                <AppShell>
                  <HomePage />
                </AppShell>
              }
            />

            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <ProfilePage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/library"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <LibraryPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/boards"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <BoardsPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/boards/new"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <BoardEditorPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/boards/:id"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <BoardDetailPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/boards/:id/edit"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <BoardEditorPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/friends"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <FriendsPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/stats"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <StatsPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/play"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <PlayPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/play/new"
              element={
                <ProtectedRoute>
                  <AppShell>
                    <CreateMatchWizardPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/room/:code"
              element={
                <ProtectedRoute>
                  <RoomPage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <DirectMessagesDrawer />
        </RealtimeNotificationsProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
