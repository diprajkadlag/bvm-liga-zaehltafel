import { assetUrl } from '../utils/assetUrl';

export interface ClubBrandingConfig {
  readonly clubName: string;
  readonly clubFullName: string;
  readonly useOfficialLogo: boolean;
  /**
   * Prototype toggle for displaying locally hosted official NRW opponent club
   * logos from `public/logos/`. Set `false` to fall back cleanly to 100%
   * original heraldic SVG shields.
   */
  readonly useOpponentOfficialLogos: boolean;
  readonly logoPath: string;
  readonly isPrototypeMode: boolean;
  readonly prototypeNoticeText: string;
  readonly colors: {
    readonly primaryCrimson: string;
    readonly primaryCrimsonHover: string;
    readonly darkAccentRed: string;
    readonly inkCharcoal: string;
  };
}

export const clubConfig: ClubBrandingConfig = {
  clubName: '1. BV Mülheim',
  clubFullName: '1. Badminton-Verein Mülheim an der Ruhr e. V.',
  useOfficialLogo: true,
  useOpponentOfficialLogos: true,
  logoPath: 'club-logo.png',
  isPrototypeMode: true,
  prototypeNoticeText: 'Inoffizielle Testversion · Prototyp',
  colors: {
    primaryCrimson: '#930404',
    primaryCrimsonHover: '#780303',
    darkAccentRed: '#EF4444',
    inkCharcoal: '#1A1A1A',
  },
};

/**
 * Resolves the local club logo asset path against Vite's `BASE_URL` so both
 * relative (`./`) and subpath (`/bvm-liga/`) GitHub Pages deployments work.
 */
export function getClubLogoUrl(baseUrl: string = import.meta.env.BASE_URL): string {
  return assetUrl(clubConfig.logoPath, baseUrl);
}
