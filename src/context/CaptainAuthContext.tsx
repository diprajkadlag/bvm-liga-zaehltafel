import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  getStoredCaptainPinToken,
  isCaptainSessionUnlocked,
  isTokenValidForConfig,
  setCaptainSessionUnlocked,
  verifyCaptainPinWithToken,
} from '../services/auth/pinAuth';
import { useLeagueData } from './LeagueDataContext';

interface CaptainAuthContextValue {
  isUnlocked: boolean;
  isPinModalOpen: boolean;
  openPinModal: (teamId?: string) => void;
  closePinModal: () => void;
  unlockWithPin: (pin: string, rememberDevice?: boolean) => Promise<boolean>;
  lock: () => void;
}

const CaptainAuthContext = createContext<CaptainAuthContextValue | null>(null);

export function CaptainAuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { adapterMode, clubConfig, isArchivedSeason } = useLeagueData();
  const [rawUnlocked, setRawUnlocked] = useState<boolean>(() =>
    isCaptainSessionUnlocked(),
  );
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [targetTeamId, setTargetTeamId] = useState<string | undefined>(
    undefined,
  );

  // Verify any stored session/device token matches the configured club PIN hashes
  useEffect(() => {
    if (!rawUnlocked) return;
    const token = getStoredCaptainPinToken();
    if (!token) {
      setCaptainSessionUnlocked(false);
      setRawUnlocked(false);
      return;
    }
    if (clubConfig && !isTokenValidForConfig(token, clubConfig)) {
      setCaptainSessionUnlocked(false);
      setRawUnlocked(false);
    }
  }, [adapterMode, clubConfig, rawUnlocked]);

  // Archived seasons are strictly read-only without wiping the remembered active-season unlock
  const isUnlocked = !isArchivedSeason && rawUnlocked;

  const openPinModal = useCallback(
    (teamId?: string) => {
      if (isArchivedSeason) return;
      setTargetTeamId(teamId);
      setIsPinModalOpen(true);
    },
    [isArchivedSeason],
  );

  const closePinModal = useCallback(() => {
    setIsPinModalOpen(false);
  }, []);

  const unlockWithPin = useCallback(
    async (pin: string, rememberDevice = false): Promise<boolean> => {
      if (!clubConfig || isArchivedSeason) return false;
      const pinToken = await verifyCaptainPinWithToken(
        pin,
        clubConfig,
        targetTeamId,
      );
      if (pinToken) {
        setCaptainSessionUnlocked(true, { rememberDevice, pinToken });
        setRawUnlocked(true);
        setIsPinModalOpen(false);
        return true;
      }
      return false;
    },
    [clubConfig, isArchivedSeason, targetTeamId],
  );

  const lock = useCallback(() => {
    setCaptainSessionUnlocked(false);
    setRawUnlocked(false);
  }, []);

  return (
    <CaptainAuthContext.Provider
      value={{
        isUnlocked,
        isPinModalOpen: !isArchivedSeason && isPinModalOpen,
        openPinModal,
        closePinModal,
        unlockWithPin,
        lock,
      }}
    >
      {children}
    </CaptainAuthContext.Provider>
  );
}

export function useCaptainAuth(): CaptainAuthContextValue {
  const ctx = useContext(CaptainAuthContext);
  if (!ctx) {
    throw new Error('useCaptainAuth must be used within CaptainAuthProvider');
  }
  return ctx;
}
