import { describe, it, expect, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// The answer the window is drawn from: what fleet-server's
// GET /site-plans/:site/cameras/:featureName returned for this test.
let answer = null;
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: answer, isPending: false, isError: false }),
}));
vi.mock('../../context/FleetLiveContext', () => ({ useFleetLiveShared: () => ({ orgId: 'org-1' }) }));
vi.mock('../../hooks/useFloatingWindow', () => ({ useFloatingWindow: () => ({ ref: null, onPointerDown: () => {} }) }));
vi.mock('../../api/siteCameras', () => ({ getSiteCamera: vi.fn(), getSiteCameraStill: vi.fn() }));

const { default: SiteCameraWindow } = await import('./SiteCameraWindow');

const relay = (src) => `https://relay/api/stream.mp4?src=${src}`;
const view = (label, over = {}) => ({
  site: 'sukari', featureName: 'Main Gate', label, state: 'live',
  cameraId: null, cameraName: null, model: null, hasSnapshot: false,
  streamUrl: relay(label || 'gate'), message: null, ...over,
});
const draw = () => renderToStaticMarkup(h(SiteCameraWindow, { site: 'sukari', featureName: 'Main Gate', onClose: () => {} }));
const count = (html, s) => html.split(s).length - 1;

describe('SiteCameraWindow', () => {
  it('draws one feed, as before, for a place with one camera', () => {
    answer = { ...view(''), cameras: [view('')] };
    const html = draw();
    expect(count(html, '<video')).toBe(1);
    expect(html).not.toContain('scam__grid');
    expect(html).not.toContain('scam--many');
  });

  it('still draws one feed from a server that predates several cameras', () => {
    answer = view('');
    expect(count(draw(), '<video')).toBe(1);
  });

  it('draws a tile per camera, two across, each named, in the order given', () => {
    const cams = [view(''), view('Left side'), view('Right side'), view('Heading to the gate')];
    answer = { ...cams[0], cameras: cams };
    const html = draw();
    expect(html).toContain('scam--many');
    expect(html).toContain('scam__grid scam__grid--two');
    expect(count(html, '<video')).toBe(4);
    for (const c of cams) expect(html).toContain(`src="${c.streamUrl}"`);
    // The first camera has no label of its own and takes the place's name.
    const names = [...html.matchAll(/aria-label="Live camera ([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual(['Main Gate', 'Left side', 'Right side', 'Heading to the gate']);
    // And each can be hidden from the strip, all shown to start with.
    expect(count(html, 'aria-pressed="true"')).toBeGreaterThanOrEqual(4);
  });

  it('one camera of several being offline is a tile that says so, not a failed window', () => {
    const cams = [view(''), view('Left side', { state: 'offline', streamUrl: null, message: 'Protect says this camera is not connected.' })];
    answer = { ...cams[0], cameras: cams };
    const html = draw();
    expect(count(html, '<video')).toBe(1);
    expect(html).toContain('Left side: Camera offline');
  });
});
