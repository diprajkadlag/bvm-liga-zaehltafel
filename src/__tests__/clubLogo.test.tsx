import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ClubLogo } from '../components/brand/ClubLogo';
import { TeamClubCrest } from '../components/brand/TeamClubCrest';
import { clubConfig, getClubLogoUrl } from '../config/clubConfig';

describe('Official 1. BV Mülheim club logo & branding', () => {
  it('stores a valid transparent RGBA PNG at public/club-logo.png', () => {
    const logoPath = path.resolve(process.cwd(), 'public', clubConfig.logoPath);
    expect(fs.existsSync(logoPath)).toBe(true);

    const buf = fs.readFileSync(logoPath);
    const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 8).equals(pngMagic)).toBe(true);

    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    const colorType = buf[25];
    expect(width).toBeGreaterThanOrEqual(256);
    expect(height).toBeGreaterThanOrEqual(256);
    expect(width).toBe(height);
    expect(colorType).toBe(6); // RGBA with alpha transparency
  });

  it('resolves logo URL cleanly for relative and subpath GitHub Pages bases', () => {
    expect(getClubLogoUrl('./')).toBe('./club-logo.png');
    expect(getClubLogoUrl('/')).toBe('/club-logo.png');
    expect(getClubLogoUrl('/bvm-liga/')).toBe('/bvm-liga/club-logo.png');
    expect(getClubLogoUrl('/bvm-liga')).toBe('/bvm-liga/club-logo.png');
    expect(getClubLogoUrl('')).toBe('./club-logo.png');
  });

  it('renders the local official logo image and falls back to inline BvmCrest SVG on error', () => {
    const { container } = render(<ClubLogo size="md" surface="dark" />);

    const img = screen.getByRole('img', { name: '1. BV Mülheim' });
    expect(img.getAttribute('src')).toContain('club-logo.png');
    expect(container.querySelector('svg')).not.toBeInTheDocument();

    fireEvent.error(img);

    expect(
      screen.queryByRole('img', { name: '1. BV Mülheim' }),
    ).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('renders newly added opponent club logos lazily inside TeamClubCrest with SVG fallback on error', () => {
    const { container } = render(<TeamClubCrest teamName="TV Refrath 1" size="sm" />);
    const img = screen.getByRole('img', { name: 'Vereinswappen TV Refrath' });
    expect(img.getAttribute('src')).toContain('logos/tv-refrath.png');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.parentElement?.className).toContain('bg-white');

    fireEvent.error(img);
    expect(screen.queryByRole('img', { name: 'Vereinswappen TV Refrath' })).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeInTheDocument();
  });
});
