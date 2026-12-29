import type { Team, TeamCategory } from '../types/domain';

export interface TeamColorTheme {
  readonly id: string;
  readonly label: string;
  readonly accentHex: string;
  readonly softBgCls: string;
  readonly pillCls: string;
  readonly activeChipCls: string;
  readonly ringCls: string;
  readonly textCls: string;
}

export const SENIOR_TEAM_COLORS: readonly TeamColorTheme[] = [
  {
    id: 'bvm-1',
    label: 'Crimson',
    accentHex: '#930404',
    softBgCls: 'bg-red-50/80 dark:bg-red-950/35',
    pillCls:
      'bg-red-50 text-[#930404] ring-1 ring-red-200/80 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-900/70',
    activeChipCls: 'border-[#930404] bg-[#930404] text-white',
    ringCls: 'ring-red-200 dark:ring-red-900/70',
    textCls: 'text-[#930404] dark:text-red-300',
  },
  {
    id: 'bvm-2',
    label: 'Royal Cobalt',
    accentHex: '#1D4ED8',
    softBgCls: 'bg-blue-50/80 dark:bg-blue-950/35',
    pillCls:
      'bg-blue-50 text-[#1D4ED8] ring-1 ring-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-900/70',
    activeChipCls: 'border-[#1D4ED8] bg-[#1D4ED8] text-white',
    ringCls: 'ring-blue-200 dark:ring-blue-900/70',
    textCls: 'text-[#1D4ED8] dark:text-blue-300',
  },
  {
    id: 'bvm-3',
    label: 'Emerald',
    accentHex: '#047857',
    softBgCls: 'bg-emerald-50/80 dark:bg-emerald-950/35',
    pillCls:
      'bg-emerald-50 text-[#047857] ring-1 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900/70',
    activeChipCls: 'border-[#047857] bg-[#047857] text-white',
    ringCls: 'ring-emerald-200 dark:ring-emerald-900/70',
    textCls: 'text-[#047857] dark:text-emerald-300',
  },
  {
    id: 'bvm-4',
    label: 'Deep Amber',
    accentHex: '#B45309',
    softBgCls: 'bg-amber-50/80 dark:bg-amber-950/35',
    pillCls:
      'bg-amber-50 text-[#B45309] ring-1 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900/70',
    activeChipCls: 'border-[#B45309] bg-[#B45309] text-white',
    ringCls: 'ring-amber-200 dark:ring-amber-900/70',
    textCls: 'text-[#B45309] dark:text-amber-300',
  },
  {
    id: 'bvm-5',
    label: 'Indigo Violet',
    accentHex: '#6D28D9',
    softBgCls: 'bg-violet-50/80 dark:bg-violet-950/35',
    pillCls:
      'bg-violet-50 text-[#6D28D9] ring-1 ring-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-900/70',
    activeChipCls: 'border-[#6D28D9] bg-[#6D28D9] text-white',
    ringCls: 'ring-violet-200 dark:ring-violet-900/70',
    textCls: 'text-[#6D28D9] dark:text-violet-300',
  },
  {
    id: 'bvm-6',
    label: 'Ocean Teal',
    accentHex: '#0F766E',
    softBgCls: 'bg-teal-50/80 dark:bg-teal-950/35',
    pillCls:
      'bg-teal-50 text-[#0F766E] ring-1 ring-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-900/70',
    activeChipCls: 'border-[#0F766E] bg-[#0F766E] text-white',
    ringCls: 'ring-teal-200 dark:ring-teal-900/70',
    textCls: 'text-[#0F766E] dark:text-teal-300',
  },
  {
    id: 'bvm-7',
    label: 'Coral Rose',
    accentHex: '#BE123C',
    softBgCls: 'bg-rose-50/80 dark:bg-rose-950/35',
    pillCls:
      'bg-rose-50 text-[#BE123C] ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-900/70',
    activeChipCls: 'border-[#BE123C] bg-[#BE123C] text-white',
    ringCls: 'ring-rose-200 dark:ring-rose-900/70',
    textCls: 'text-[#BE123C] dark:text-rose-300',
  },
] as const;

export const JUGEND_TEAM_COLORS: readonly TeamColorTheme[] = [
  {
    id: 'jugend-1',
    label: 'Sky',
    accentHex: '#0369A1',
    softBgCls: 'bg-sky-50/80 dark:bg-sky-950/35',
    pillCls:
      'bg-sky-50 text-[#0369A1] ring-1 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-900/70',
    activeChipCls: 'border-[#0369A1] bg-[#0369A1] text-white',
    ringCls: 'ring-sky-200 dark:ring-sky-900/70',
    textCls: 'text-[#0369A1] dark:text-sky-300',
  },
  {
    id: 'jugend-2',
    label: 'Lime',
    accentHex: '#4D7C0F',
    softBgCls: 'bg-lime-50/80 dark:bg-lime-950/35',
    pillCls:
      'bg-lime-50 text-[#4D7C0F] ring-1 ring-lime-200/80 dark:bg-lime-950/60 dark:text-lime-300 dark:ring-lime-900/70',
    activeChipCls: 'border-[#4D7C0F] bg-[#4D7C0F] text-white',
    ringCls: 'ring-lime-200 dark:ring-lime-900/70',
    textCls: 'text-[#4D7C0F] dark:text-lime-300',
  },
  {
    id: 'jugend-3',
    label: 'Orange',
    accentHex: '#C2410C',
    softBgCls: 'bg-orange-50/80 dark:bg-orange-950/35',
    pillCls:
      'bg-orange-50 text-[#C2410C] ring-1 ring-orange-200/80 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-900/70',
    activeChipCls: 'border-[#C2410C] bg-[#C2410C] text-white',
    ringCls: 'ring-orange-200 dark:ring-orange-900/70',
    textCls: 'text-[#C2410C] dark:text-orange-300',
  },
  {
    id: 'jugend-4',
    label: 'Fuchsia',
    accentHex: '#C026D3',
    softBgCls: 'bg-fuchsia-50/80 dark:bg-fuchsia-950/35',
    pillCls:
      'bg-fuchsia-50 text-[#C026D3] ring-1 ring-fuchsia-200/80 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:ring-fuchsia-900/70',
    activeChipCls: 'border-[#C026D3] bg-[#C026D3] text-white',
    ringCls: 'ring-fuchsia-200 dark:ring-fuchsia-900/70',
    textCls: 'text-[#C026D3] dark:text-fuchsia-300',
  },
  {
    id: 'jugend-5',
    label: 'Cyan',
    accentHex: '#0E7490',
    softBgCls: 'bg-cyan-50/80 dark:bg-cyan-950/35',
    pillCls:
      'bg-cyan-50 text-[#0E7490] ring-1 ring-cyan-200/80 dark:bg-cyan-950/60 dark:text-cyan-300 dark:ring-cyan-900/70',
    activeChipCls: 'border-[#0E7490] bg-[#0E7490] text-white',
    ringCls: 'ring-cyan-200 dark:ring-cyan-900/70',
    textCls: 'text-[#0E7490] dark:text-cyan-300',
  },
  {
    id: 'jugend-6',
    label: 'Indigo',
    accentHex: '#4F46E5',
    softBgCls: 'bg-indigo-50/80 dark:bg-indigo-950/35',
    pillCls:
      'bg-indigo-50 text-[#4F46E5] ring-1 ring-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-900/70',
    activeChipCls: 'border-[#4F46E5] bg-[#4F46E5] text-white',
    ringCls: 'ring-indigo-200 dark:ring-indigo-900/70',
    textCls: 'text-[#4F46E5] dark:text-indigo-300',
  },
  {
    id: 'jugend-7',
    label: 'Pink',
    accentHex: '#DB2777',
    softBgCls: 'bg-pink-50/80 dark:bg-pink-950/35',
    pillCls:
      'bg-pink-50 text-[#DB2777] ring-1 ring-pink-200/80 dark:bg-pink-950/60 dark:text-pink-300 dark:ring-pink-900/70',
    activeChipCls: 'border-[#DB2777] bg-[#DB2777] text-white',
    ringCls: 'ring-pink-200 dark:ring-pink-900/70',
    textCls: 'text-[#DB2777] dark:text-pink-300',
  },
  {
    id: 'jugend-8',
    label: 'Teal',
    accentHex: '#0F766E',
    softBgCls: 'bg-teal-50/80 dark:bg-teal-950/35',
    pillCls:
      'bg-teal-50 text-[#0F766E] ring-1 ring-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-900/70',
    activeChipCls: 'border-[#0F766E] bg-[#0F766E] text-white',
    ringCls: 'ring-teal-200 dark:ring-teal-900/70',
    textCls: 'text-[#0F766E] dark:text-teal-300',
  },
] as const;

export type TeamColorMode = 'team' | 'club';

/**
 * Returns a consistent, unique club color theme for every Senior (1–7) and
 * Phase-2 Youth (`jugend`) team. When `colorMode === 'club'`, all teams use
 * the restrained club crimson accent.
 */
export function getTeamColor(
  teamOrId: Pick<Team, 'id' | 'category' | 'number'> | string | undefined,
  category?: TeamCategory,
  teamNumber?: number,
  colorMode: TeamColorMode = 'team',
): TeamColorTheme {
  if (colorMode === 'club') {
    return SENIOR_TEAM_COLORS[0]!;
  }

  const id = typeof teamOrId === 'string' ? teamOrId : teamOrId?.id ?? '';
  const resolvedCategory: TeamCategory =
    category ??
    (typeof teamOrId === 'object' && teamOrId
      ? teamOrId.category
      : id.startsWith('jugend') ||
          id.startsWith('j') ||
          /-([jsm])\d+$/i.test(id)
        ? 'jugend'
        : 'senioren');

  const numFromIdMatch = id.match(/(\d+)$/);
  const resolvedNumber =
    teamNumber ??
    (typeof teamOrId === 'object' && teamOrId ? teamOrId.number : undefined) ??
    (numFromIdMatch ? Number(numFromIdMatch[1]) : 1);

  const safeIdx = Math.max(0, Math.trunc(resolvedNumber) - 1);

  if (resolvedCategory === 'jugend') {
    return JUGEND_TEAM_COLORS[safeIdx % JUGEND_TEAM_COLORS.length]!;
  }

  return SENIOR_TEAM_COLORS[safeIdx % SENIOR_TEAM_COLORS.length]!;
}
