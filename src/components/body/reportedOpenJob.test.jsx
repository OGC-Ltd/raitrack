/**
 * What the open job is, under "Reported" (operator, 25 Dec 2026). A unit is
 * Reported for ANY open job, so the line says which: Mufindi's FT 03 showed
 * Reported on Battery Disconnection while in the workshop for a ball joint.
 */
import { describe, it, expect, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock('../../context/AppContext', () => ({ useAppActions: () => ({}) }));
vi.mock('../../hooks/useWindowTelemetry', () => ({ useWindowTelemetry: () => ({ pings: [], loading: false, error: null }) }));

const { openJobWords, ReportedNote, OPEN_JOB_TEXT_MAX } = await import('./SensorPanel');

describe('the open job under Reported', () => {
  it('says where the job is and the fault as written', () => {
    expect(openJobWords({ queue: 'workshop', suspectedFault: 'looseness of boljoint' }).text).toBe('Workshop: looseness of boljoint');
    expect(openJobWords({ queue: 'controltech', suspectedFault: 'Fuel probe battery: Needs Replacement (3.20 V)' }).text)
      .toBe('ControlTech: Fuel probe battery: Needs Replacement (3.20 V)');
  });

  it('falls back to the problem note, then says nothing was written', () => {
    expect(openJobWords({ queue: 'workshop', problemNote: 'Bearing broken' }).text).toBe('Workshop: Bearing broken');
    expect(openJobWords({ queue: 'workshop' }).text).toBe('Workshop: No fault written');
    expect(openJobWords({ suspectedFault: 'Puncture' }).text).toBe('Puncture');
  });

  it('cuts a long fault short, the whole of it on hover', () => {
    const long = 'Fuel probe stopped reading and always reads 0 litres since the service';
    const w = openJobWords({ queue: 'controltech', suspectedFault: long });
    expect(w.text.length).toBeLessThanOrEqual('ControlTech: '.length + OPEN_JOB_TEXT_MAX);
    expect(w.text.endsWith('…')).toBe(true);
    expect(w.title).toBe(`ControlTech: ${long}`);
  });

  it('lists two jobs at most, then how many more', () => {
    const jobs = [
      { queue: 'controltech', suspectedFault: 'Fuel probe always reads 0 litres' },
      { queue: 'workshop', suspectedFault: 'Fuel system problem and hand brake problem' },
      { queue: 'workshop', suspectedFault: 'Puncture' },
    ];
    const out = renderToStaticMarkup(h(ReportedNote, { jobs }));
    expect(out).toContain('Reported');
    expect(out).toContain('ControlTech: Fuel probe always reads 0 litres');
    expect(out).toContain('Workshop: Fuel system problem and hand brake problem');
    expect(out).not.toContain('Puncture');
    expect(out).toContain('+1 more');
    expect(renderToStaticMarkup(h(ReportedNote, { jobs: [] }))).toBe('');
  });
});
