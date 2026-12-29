import { lazy, Suspense } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { CaptainPinModal } from './components/captain/CaptainPinModal';
import { AppErrorBoundary } from './components/layout/AppErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { CaptainAuthProvider } from './context/CaptainAuthContext';
import { LeagueDataProvider, useLeagueData } from './context/LeagueDataContext';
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

/** The season is a part of the match ID, so a link without it still works. */
function MatchRoute() {
  const { tieId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const { seasons, seasonId } = useLeagueData();
  const season = seasons.find((s) => tieId.startsWith(`${s.id}-`));
  if (
    season &&
    season.id !== seasonId &&
    season.id !== searchParams.get('season')
  ) {
    const next = new URLSearchParams(searchParams);
    next.set('season', season.id);
    return <Navigate to={`/match/${tieId}?${next}`} replace />;
  }
  return <MatchDetailPage />;
}

/** The link "Anleitung" also works when the page is already open. */
function FeedbackRoute() {
  return <FeedbackPage visit={useLocation().key} />;
}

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
                        <Route path="/match/:tieId" element={<MatchRoute />} />
                        <Route path="/feedback" element={<FeedbackRoute />} />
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
