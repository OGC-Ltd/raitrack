import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// The drawer's Enforcement switch (operator, 8 Dec 2026). The map said
// "Enforced" / "Not enforced" on every fence and nothing could change it, so
// 145 fences sat drawn and switched off — every route corridor among them.
vi.mock('../../context/AppContext', () => ({ useCompanies: () => ({ activeCompany: { code: 'KABRAS' } }) }));
vi.mock('../../hooks/useEstateZones', () => ({ reloadEstateZones: async () => {} }));

const { default: GeofenceDrawer } = await import('./GeofenceDrawer');

const fence = (props) => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: [[34.8, 0.3], [34.9, 0.4]] },
  properties: { id: 'g1', name: 'Kabras - Khalaba Route', purpose: 'road', category: 'road', fenceType: 'LINE', widthM: 50, source: 'app', rule: null, ...props },
});
const draw = (editing) => renderToStaticMarkup(
  <GeofenceDrawer map={null} maps={null} DomMarker={null} orgId="o" fences={[]} vehicles={[]}
                  editing={editing} canDelete clickRef={{ current: null }} onClose={() => {}} />,
);

describe("the geofence form's enforcement switch", () => {
  it('reads a switched-off fence as off, and says what that means', () => {
    const html = draw(fence({ isActive: false }));
    expect(html).toContain('Enforced');
    expect(html).toContain('Drawn but switched off');
    expect(html).not.toMatch(/type="checkbox" checked/);
  });

  it('reads an enforced fence as on', () => {
    const html = draw(fence({ isActive: true }));
    expect(html).toMatch(/type="checkbox" checked/);
    expect(html).toContain('checked on every position');
  });

  it('treats a fence that says nothing about it as enforced, as the server does', () => {
    expect(draw(fence({}))).toMatch(/type="checkbox" checked/);
  });

  it('is not offered on a fence being drawn: the create route takes no isActive', () => {
    expect(draw(null)).not.toContain('Enforcement');
  });
});
