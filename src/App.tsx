import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CaptainPinModal } from './components/captain/CaptainPinModal';
import { AppErrorBoundary } from './components/layout/AppErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { CaptainAuthProvider } from './context/CaptainAuthContext';
import { LeagueDataProvider } from './context/LeagueDataContext';
import { OfficialCommentsProvider } from './context/OfficialCommentsContext';
import { PwaInstallProvider } from './context/PwaInstallContext';
import { ThemeProvider } from './context/ThemeContext';
import { LoadingState } from './design/States';
import { TeamsPage } from './pages/TeamsPage';

const LivePage = lazy(() =>
  import('./pages/LivePage').then((m) => ({ default: m.LivePage })),
);
const SchedulePage = lazy(() =>
  import('./pages/SchedulePage').then((m) => ({ default: m.SchedulePage })),
);
const MatchDetailPage = lazy(() =>
  import('./pages/MatchDetailPage').then((m) => ({ default: m.MatchDetailPage })),
);
const FeedbackPage = lazy(() =>
  import('./pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })),
);
const ImpressumPage = lazy(() =>
  import('./pages/ImpressumPage').then((m) => ({ default: m.ImpressumPage })),
);
const DatenschutzPage = lazy(() =>
  import('./pages/DatenschutzPage').then((m) => ({ default: m.DatenschutzPage })),
);

export function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <PwaInstallProvider>
          <HashRouter>
            <LeagueDataProvider>
              <CaptainAuthProvider>
                <OfficialCommentsProvider>
                  <AppShell>
                    <Suspense fallback={<LoadingState />}>
                      <Routes>
                        <Route path="/" element={<TeamsPage />} />
                        <Route path="/teams" element={<TeamsPage />} />
                        <Route path="/live" element={<LivePage />} />
                        <Route path="/spielplan" element={<SchedulePage />} />
                        <Route path="/match/:tieId" element={<MatchDetailPage />} />
                        <Route path="/feedback" element={<FeedbackPage />} />
                        <Route path="/impressum" element={<ImpressumPage />} />
                        <Route path="/datenschutz" element={<DatenschutzPage />} />
                        <Route path="*" element={<Navigate to="/teams" replace />} />
                      </Routes>
                    </Suspense>
                  </AppShell>
                </OfficialCommentsProvider>
                <CaptainPinModal />
              </CaptainAuthProvider>
            </LeagueDataProvider>
          </HashRouter>
        </PwaInstallProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}

export default App;
