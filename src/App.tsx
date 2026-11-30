import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { VaultProvider, useVault } from '@/features/auth/VaultContext';
import { AuthScreen } from '@/features/auth/AuthScreen';
import { RecoveryCodeScreen, VaultSetup, VaultUnlock } from '@/features/auth/VaultGate';
import { Splash } from '@/components/Brand';
import { ConfirmProvider } from '@/components/ui/ConfirmProvider';
import { UpdateNotice } from '@/components/UpdateNotice';
import { WritingSettingsProvider } from '@/features/settings/WritingSettings';
import { HomePage } from '@/features/workspace/HomePage';
import { WorkspacePage } from '@/features/workspace/WorkspacePage';
import { appBase } from '@/lib/config';

function AppGate() {
  const auth = useAuth();
  const vault = useVault();

  if (auth.loading) return <Splash />;
  if (auth.cloud && !auth.session && !auth.localMode) return <AuthScreen />;
  if (vault.status === 'loading') return <Splash />;
  if (vault.status === 'setup') return <VaultSetup />;
  if (vault.status === 'locked') return <VaultUnlock />;
  if (vault.recoveryCode) return <RecoveryCodeScreen />;
  return <Outlet />;
}

function basename(): string {
  const base = appBase.replace(/\/$/, '');
  return base || '/';
}

export default function App() {
  return (
    <>
      <UpdateNotice />
      <AuthProvider>
        <VaultProvider>
          <WritingSettingsProvider>
            <ConfirmProvider>
              <BrowserRouter basename={basename()}>
                <Routes>
                  <Route element={<AppGate />}>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/p/:projectId" element={<WorkspacePage />} />
                    <Route path="/p/:projectId/d/:docId" element={<WorkspacePage />} />
                    <Route path="/p/:projectId/x/:section" element={<WorkspacePage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Route>
                </Routes>
              </BrowserRouter>
            </ConfirmProvider>
          </WritingSettingsProvider>
        </VaultProvider>
      </AuthProvider>
    </>
  );
}
