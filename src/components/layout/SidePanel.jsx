// SidePanel — left sidebar: weather card, stats grid, nav, map layers.
// Sample 2 design: cloud illustration weather, bordered stat boxes, bordered nav and layers sections.

import { useState, useEffect, useRef } from 'react';
import { MENU_ROOM_EVENT } from '../../lib/menuRoom';
import { useAppSelector, useAppActions, useCompanies } from '../../context/AppContext';
import { useFleetLiveShared } from '../../context/FleetLiveContext';
import { usePermissions } from '../../hooks/usePermissions';
import COMPANIES from '../../data/companyData';
import { useMapLayers } from '../../context/MapLayersContext';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { STATUS_STATS, FLAGGED_ONLY_HIDDEN, countStatuses } from '../../lib/fleetStatusStats';
import { useApiData } from '../../hooks/useApiData';
import { getTrackerCoverage } from '../../api/trackerCoverage';
// Units whose tracker has reported since local midnight (operator, 13 Dec 2026)
import { reportedToday } from '../../lib/unitsReportedToday';
import FleetsTree from './FleetsTree';
import FleetAIInsightCard from '../cards/FleetAIInsightCard';
import ErrorBoundary from '../shared/ErrorBoundary';
import { versionLabel, buildDetail } from '../../lib/version';
import { useAlertSummary, badgeText } from '../../hooks/useAlertSummary';
import { useFuelAlarm } from '../../hooks/useFuelAlarm';
import { useFollowUpCount } from '../../hooks/useFollowUpCount';
import ReportIcon from '../shared/ReportIcon';
import { ORG_CODE_BY_COMPANY } from '../../api/org';
import { REPORT_NODES, reportKeysFor, useCurrentReport, chooseReport, firstReport } from '../../lib/reportNav';
import { buildNavRows, groupOf, toggleGroup } from '../../lib/navGroups';
import './SidePanel.css';
import { withOrgLabel } from '../../lib/orgLabels';
import { SHOW_FUEL_AUDIT } from '../../lib/openFuelAudit';

export const NAV_ITEMS = [
  { key: 'fleet',        label: 'Live Map',     icon: 'map-2',     permission: 'map:read'         },
  // Dashcam alarms with their clips (Control Tech VSS), for organisations whose
  // vehicles carry VSS cameras; usePermissions grants 'vss:alarms' only there.
  // Opened from the map's tool rail, not the sidebar (operator, 2026-10-27):
  // section 'rail' keeps it out of both sidebar lists, while App still treats
  // it as a page it may show.
  { key: 'dashcam',      label: 'Alarms',       icon: 'video',     permission: 'vss:alarms', section: 'rail' },
  // Fuel and overspeeding alerts from every organisation the account holds,
  // escalated and de-escalated in one place (operator, 2026-10-12). Either
  // grant opens it: the page shows each kind only where it is held.
  { key: 'alerts',       label: 'Alerts',       icon: 'bell-ringing', permission: ['alerts:read', 'fuel_theft:read', 'analytics:read'] },
  { key: 'drivers',      label: 'Drivers',      icon: 'users',     permission: 'driver:read'      },
  { key: 'analytics',    label: 'Analytics',    icon: 'chart-bar', permission: 'analytics:read'   },
  // Reports: harsh acceleration, night driving, overspeeding, utilisation (operator, 2026-11-01).
  { key: 'reports',      label: 'Reports',      icon: 'file-analytics', permission: 'analytics:read' },
  // Driver Conduct: the dashboard a director reads — how much of the fleet we
  // can see, what it did, what was done about it, and whether that changed
  // anything (operator, 2026-12-14). A standing page of its own, not a report
  // inside Reports: it answers a question rather than listing rows. Same
  // grant as Reports and as the conduct follow-up on the server.
  { key: 'driverConduct', label: 'Conduct', icon: 'shield-check', permission: 'analytics:read' },
  // Either grant opens it since 11 Dec 2026, when Fuel Audit was folded in as
  // a view (MaintenanceScreen VIEWS). An account holding fuel_audit:read
  // without sensor:read reached the Audit page from its own sidebar item
  // before, and would otherwise have lost it with that item; inside the page
  // each view keeps its own permission, so neither grant leaks the other's.
  // While Fuel Audit is hidden (SHOW_FUEL_AUDIT), fuel_audit:read alone would open an empty page.
  { key: 'maintenance',  label: 'Maintenance',  icon: 'tool',      permission: SHOW_FUEL_AUDIT ? ['sensor:read', 'fuel_audit:read'] : 'sensor:read' },
  // Work Plan: FactorySuite's plan submissions board, which department sent
  // the day's work plan and whether by 16:00. Was Maintenance › Plan; its own
  // item since 2026-11-20 (operator: "rename to work plan"). Only where
  // FactorySuite keeps work plans; see usePermissions' WORK_PLANS.
  { key: 'plans',        label: 'Work Plan',    icon: 'clipboard-list', permission: 'work_plans:read' },
  // The Vehicle Support and Repair Workflow: flag, assess, book, repair,
  // verify. On repair:read alone, so the Control Room's operator and
  // supervisor (no sensor:read) reach it.
  { key: 'workshop',     label: 'Workshop',     icon: 'car-garage', permission: 'repair:read'     },
  // Fuel: FactorySuite's fuel module, machine by machine (operator,
  // 2026-11-14). Only where FactorySuite fuels by work plan; see
  // usePermissions' FACTORY_FUEL.
  { key: 'fuel',         label: 'Fuel',         icon: 'gas-station', permission: 'factory_fuel:read' },
  // Gate log: sign-outs and returns at the gate, the Ops Room Operator's page
  // (operator, 2026-11-25). Before Weighbridges so that role lands on it.
  { key: 'gateLog',      label: 'Gate log',     icon: 'door-exit', permission: 'gate_log:read'    },
  { key: 'weighbridges', label: 'Weighbridges', icon: 'scale',     permission: 'weighbridge:read' },
  // Planner: a truck's delivery sheet for a day, its customers' geofences,
  // and plan against actual (operator, 2026-11-11). Menengai only, by
  // usePermissions' PLANNER_ORGS. In the map's Tools menu for a few hours on
  // 2026-11-21, then back in the sidebar (operator: "return the planner to
  // the side panel").
  { key: 'planner',      label: 'Planner',      icon: 'calendar-time', permission: 'planner:read'     },
  // Fuel Audit is NOT here any more (operator, 11 Dec 2026: "fold it into
  // maintenance"). Cases found to be a faulty probe, and their repairs, are a
  // view inside Maintenance — see MaintenanceScreen's VIEWS and
  // lib/openFuelAudit, which is how anything opens it now. It keeps its own
  // `fuel_audit:read` grant there, so who can read it has not changed.
  // Fuel > Report: advanced fuel analysis for one unit over a period.
  { key: 'fuelReport',   label: 'Fuel Metrics', icon: 'report-analytics', permission: 'fuel_filling:read', section: 'system' },
  // Logbook (was Highlights): how one unit was used over a period — drive hours, km, fuel,
  // where it spent its time — with the workbook and a PDF. Its own slug since
  // 2026-10-26: operator and technician read telemetry but get no Logbook.
  { key: 'usageReview',  label: 'Logbook',      icon: 'car', permission: 'logbook:read', section: 'system' },
];

function weatherDesc(code) {
  if (code === 0)              return 'Sunny';
  if (code <= 2)               return 'Partly Cloudy';
  if (code <= 3)               return 'Cloudy';
  if (code <= 49)              return 'Foggy';
  if (code <= 55)              return 'Drizzle';
  if (code <= 65)              return 'Rainy';
  if (code <= 75)              return 'Snow';
  if (code <= 82)              return 'Showers';
  if (code <= 99)              return 'Thunderstorm';
  return 'Cloudy';
}

function WeatherIcon({ code, size = 28 }) {
  const isSun    = code === 0;
  const isPartly = code >= 1 && code <= 2;
  const isCloudy = code === 3;
  const isRainy  = (code >= 51 && code <= 67) || (code >= 80 && code <= 82);
  const isStorm  = code >= 95;

  if (isSun) return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="7" fill="#fbbf24"/>
      {[0,45,90,135,180,225,270,315].map((a,i) => (
        <line key={i}
          x1={16 + 10*Math.cos(a*Math.PI/180)} y1={16 + 10*Math.sin(a*Math.PI/180)}
          x2={16 + 14*Math.cos(a*Math.PI/180)} y2={16 + 14*Math.sin(a*Math.PI/180)}
          stroke="#fbbf24" strokeWidth="2" strokeLinecap="round"/>
      ))}
    </svg>
  );

  if (isPartly) return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <circle cx="18" cy="11" r="6" fill="#fbbf24"/>
      <ellipse cx="14" cy="22" rx="12" ry="6" fill="#94a3b8"/>
      <ellipse cx="10" cy="19" rx="7" ry="6" fill="#94a3b8"/>
      <ellipse cx="18" cy="18" rx="8" ry="6" fill="#cbd5e1"/>
    </svg>
  );

  if (isCloudy) return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <ellipse cx="16" cy="22" rx="13" ry="6" fill="#94a3b8"/>
      <ellipse cx="11" cy="18" rx="8" ry="7" fill="#94a3b8"/>
      <ellipse cx="19" cy="17" rx="9" ry="7" fill="#cbd5e1"/>
    </svg>
  );

  if (isRainy) return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <ellipse cx="16" cy="16" rx="12" ry="6" fill="#94a3b8"/>
      <ellipse cx="11" cy="13" rx="7" ry="6" fill="#94a3b8"/>
      <ellipse cx="19" cy="12" rx="8" ry="6" fill="#cbd5e1"/>
      <line x1="10" y1="23" x2="8"  y2="28" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round"/>
      <line x1="16" y1="24" x2="14" y2="29" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round"/>
      <line x1="22" y1="23" x2="20" y2="28" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round"/>
    </svg>
  );

  if (isStorm) return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <ellipse cx="16" cy="14" rx="12" ry="6" fill="#64748b"/>
      <ellipse cx="11" cy="11" rx="7" ry="6" fill="#64748b"/>
      <polygon points="18,18 12,26 16,22 10,30 20,22 15,26" fill="#fbbf24"/>
    </svg>
  );

  // default cloudy
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <ellipse cx="16" cy="20" rx="12" ry="6" fill="#94a3b8"/>
      <ellipse cx="11" cy="17" rx="7" ry="6" fill="#94a3b8"/>
      <ellipse cx="19" cy="16" rx="8" ry="6" fill="#cbd5e1"/>
    </svg>
  );
}

function useWeather(lat, lng) {
  const [weather, setWeather] = useState(null);
  useEffect(() => {
    if (!lat || !lng) return;
    const url = `https://api.open-meteo.com/v1/forecast?` +
      `latitude=${lat}&longitude=${lng}` +
      `&current=temperature_2m,weathercode,windspeed_10m,relativehumidity_2m` +
      `&daily=weathercode,temperature_2m_max,precipitation_probability_max` +
      `&timezone=Africa%2FNairobi&forecast_days=4`;
    fetch(url)
      .then(r => r.json())
      .then(data => {
        const cur  = data.current;
        const daily = data.daily;
        const forecast = [1, 2, 3].map(i => ({
          day:   new Date(daily.time[i]).toLocaleDateString('en-KE', { weekday: 'short' }).toUpperCase(),
          code:  daily.weathercode[i],
          temp:  Math.round(daily.temperature_2m_max[i]),
          rain:  daily.precipitation_probability_max[i],
        }));
        setWeather({
          temp:     Math.round(cur.temperature_2m),
          code:     cur.weathercode,
          desc:     weatherDesc(cur.weathercode),
          humidity: cur.relativehumidity_2m,
          wind:     Math.round(cur.windspeed_10m),
          forecast,
        });
      })
      .catch(() => {});
  }, [lat, lng]);
  return weather;
}

export default function SidePanel() {
  /* Collapse follows the screen until the operator overrides it.
   *
   * `null` means "whatever this screen size wants". Once the hamburger is
   * pressed the choice is theirs and is kept, because a sidebar that
   * re-collapsed itself on the next render would fight the person using it.
   *
   * ## Only a TABLET collapses by default
   *
   * A laptop does not, although it is narrow enough to be tempting. The stat
   * grid lives in here, and StatusRail — the thing that puts those filters
   * back — only appears at 1023px and below. Collapsing at 1100px would leave
   * that range with no status filter on screen at all until somebody thought
   * to open a menu. At 1024 the panel is 260px against a 764px map, which is
   * a worse map but a complete app.
   *
   * The override is dropped when the breakpoint CHANGES, which is the case it
   * would otherwise get wrong: a sidebar opened on a desktop and then carried
   * to a tablet by a rotation would cover the map with no way to tell why. */
  const [userCollapsed, setUserCollapsed] = useState(null);
  const { isTablet, isLaptop } = useBreakpoint();

  const autoCollapsed = isTablet;
  const collapsed = userCollapsed ?? autoCollapsed;
  /* On a tablet the open sidebar is a temporary overlay over the map, not a
   * third column — there is no room for a third column.
   *
   * `isTablet`, not `isCompact`. The only width isCompact adds is the phone,
   * where this sidebar is `display: none` and there is no overlay to dismiss —
   * but `autoCollapsed` is false there too, so every phone rendered the scrim
   * below, a full-screen button over the map that nothing could close. It went
   * unnoticed because the map used to paint over it. */
  const asOverlay = isTablet && !collapsed;

  useEffect(() => { setUserCollapsed(null); }, [isTablet, isLaptop]);

  const desktopActiveTab = useAppSelector((a) => a.desktopActiveTab);

  /* The dashcam page wants the width for footage, so opening it folds the
   * menu to its icon rail. Leaving hands back whatever the menu was before,
   * and pressing the hamburger on the page still opens it. */
  const beforeDashcam = useRef(undefined);
  useEffect(() => {
    if (desktopActiveTab === 'dashcam') {
      if (beforeDashcam.current === undefined) {
        beforeDashcam.current = userCollapsed;
        setUserCollapsed(true);
      }
    } else if (beforeDashcam.current !== undefined) {
      setUserCollapsed(beforeDashcam.current);
      beforeDashcam.current = undefined;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a page change should fold or restore
  }, [desktopActiveTab]);
  /* A page showing a side panel beside its table asks for room
   * (lib/menuRoom): the menu folds if open, and opens again when the panel
   * closes, but only if it was the panel that folded it. Pressing the toggle
   * in between makes the choice the operator's again. */
  const now = useRef({ collapsed, userCollapsed });
  useEffect(() => { now.current = { collapsed, userCollapsed }; });
  const foldedFor = useRef(null); // { prev }: the userCollapsed to go back to, while folded for a panel
  useEffect(() => {
    const onRoom = (e) => {
      if (e.detail?.need) {
        if (!now.current.collapsed && foldedFor.current === null) {
          foldedFor.current = { prev: now.current.userCollapsed };
          setUserCollapsed(true);
        }
      } else if (foldedFor.current) {
        const { prev } = foldedFor.current;
        foldedFor.current = null;
        setUserCollapsed(prev);
      }
    };
    window.addEventListener(MENU_ROOM_EVENT, onRoom);
    return () => window.removeEventListener(MENU_ROOM_EVENT, onRoom);
  }, []);

  const { setDesktopActiveTab } = useAppActions();
  const { activeCompany } = useCompanies();
  const { can, orgCode } = usePermissions();
  const mainNavItems = NAV_ITEMS.filter(item => !item.section && can(item.permission))
    .map(item => withOrgLabel(item, orgCode));
  const systemItems = NAV_ITEMS.filter(item => item.section === 'system' && can(item.permission));
  const { orgId } = useFleetLiveShared();
  // The end-of-shift report is a tab on the Reports page (operator, 2026-11-01).
  /* The menu as rows: plain pages, and the operator's two parent groups
   * (lib/navGroups). Grouping is presentation only — every page keeps its own
   * tab key and its own permission, so nobody gains or loses access by it.
   *
   * Fuel Metrics and Logbook are drawn from the 'system' list too: they are
   * children of Analytics now, and were previously pinned at the sidebar's
   * foot in a section of their own. */
  const groupable = [...mainNavItems, ...systemItems.map((i) => withOrgLabel(i, orgCode))];
  const navRows = buildNavRows(groupable);
  /* ONE group open at a time (operator, 11 Dec 2026: "when i open one, the
   * other one closes, they should not open both"). An accordion, not a set of
   * independent folders — with both open the menu is as long as the flat list
   * it replaced, which defeats the grouping.
   *
   * `undefined` means "follow the page you are on", which is the state after
   * every navigation: arriving anywhere opens the group that holds it and
   * shuts the other. `null` means the operator shut the open one and wants
   * nothing open. Anything else is the group they chose. */
  const [pickedGroup, setPickedGroup] = useState(undefined);
  const currentGroup = groupOf(desktopActiveTab);
  const openGroup = pickedGroup === undefined ? currentGroup : pickedGroup;
  // Changing page hands the choice back to the page, so the menu always shows
  // where you are rather than where you last clicked.
  useEffect(() => { setPickedGroup(undefined); }, [desktopActiveTab]);
  // Every page the menu above reaches, groups opened out: the folded rail
  // draws these as tiles, and the foot section below shows only what the
  // menu did NOT already list.
  const railItems = navRows.flatMap((r) => (r.type === 'group' ? r.items : [r.item]));
  const railKeys = new Set(railItems.map((i) => i.key));
  const footItems = systemItems.filter((i) => !railKeys.has(i.key));
  // Reports is a tree: a node per report the grants allow, each opening the
  // page on that report (operator, 2026-11-02). Open while on the page.
  const reportKeys = reportKeysFor(can, activeCompany?.code ?? ORG_CODE_BY_COMPANY[activeCompany?.id] ?? null);
  const reportNodes = REPORT_NODES.filter((n) => reportKeys.includes(n.key));
  const current = useCurrentReport();
  const shownReport = reportKeys.includes(current) ? current : firstReport(reportKeys);
  const [reportsOpen, setReportsOpen] = useState(desktopActiveTab === 'reports');
  useEffect(() => { if (desktopActiveTab === 'reports') setReportsOpen(true); }, [desktopActiveTab]);
  // Open alerts across every organisation held (the Alerts page's default week).
  const alertSummary = useAlertSummary(can(NAV_ITEMS.find(n => n.key === 'alerts')?.permission));
  const openAlerts = alertSummary?.open ?? 0;
  // Driver conduct cases nobody has acted on yet (lib/followUp).
  const pendingCases = useFollowUpCount(orgId);
  // A new fuel theft alert: the Alerts button shakes in red until the page is opened.
  const fuelAlarm = useFuelAlarm(alertSummary);
  // `activeFilter` comes from the map rather than from local state here.
  // The local copy could not see the map clearing the filter on its own — on a
  // company switch, or when focusing a single unit — so a card stayed lit over
  // a map showing the whole fleet again.
  const { applyFilter, activeFilter } = useMapLayers();

  const { vehicles = [], loading } = useFleetLiveShared();

  // Counted with the SAME predicate the map filter uses, so clicking a card
  // always shows exactly the number printed on it. One pass over the fleet for
  // all six — see lib/fleetStatusStats.
  const counts  = countStatuses(vehicles);
  const waiting = loading && vehicles.length === 0;

  /* Fleet size and tracker coverage for the units card (operator, 11 Dec
   * 2026). A separate question from the six status buckets above: those count
   * what is REPORTING, this counts what is FITTED, and the two disagree by
   * design — Sukari's 311 factory-register machines have no tracker to be
   * online with.
   *
   * Its own cheap endpoint rather than the live fleet list, because the list
   * cannot tell a tracker that is silent from a machine that never had one.
   * Cached per organisation and not polled: a fleet's device fit changes when
   * somebody installs a tracker, not every few seconds. A failure leaves
   * `coverage` null and the card simply keeps its old shape. */
  const { data: coverage } = useApiData(
    () => getTrackerCoverage({ companyId: activeCompany?.id }),
    [activeCompany?.id],
    { cacheKey: activeCompany?.id ? `tracker-coverage:${activeCompany.id}` : null },
  );

  // Fallback to companyData coordinates if server company lacks them
  const companyFallback = COMPANIES?.find(c =>
    c.id === activeCompany?.id ||
    c.name === activeCompany?.name
  );
  const hqLat = activeCompany?.hqLat ?? companyFallback?.hqLat;
  const hqLng = activeCompany?.hqLng ?? companyFallback?.hqLng;
  const hqLocation = activeCompany?.hqLocation ?? companyFallback?.hqLocation;

  // Weather card removed for now — useWeather(hqLat, hqLng) is ready when it returns.

  const handleNav = (key) => {
    if (can(NAV_ITEMS.find(n => n.key === key)?.permission)) {
      setDesktopActiveTab(key);
      // Picking a destination is the end of the errand the overlay was opened
      // for, so it closes itself rather than staying over the screen it just
      // navigated to.
      if (asOverlay) setUserCollapsed(true);
    }
  };

  /* One nav row. `inGroup` indents it and, for Reports, drops its own tree of
   * report names: nested inside Analytics that would be a third level, and
   * fifteen report names under a parent under a parent is the clutter this
   * grouping exists to remove. The picker on the Reports page itself is
   * unchanged, so no report became harder to reach than one extra click.
   * Ungrouped — an account that sees Reports and nothing else in Analytics —
   * it keeps the tree exactly as before. */
  const renderNavItem = (item, inGroup) => {
    if (inGroup) {
      const on = desktopActiveTab === item.key;
      return (
        <button
          key={item.key}
          type="button"
          className={`sp-nav-item sp-nav-sub-item${on ? ' sp-nav-item--active' : ''}${item.key === 'alerts' && fuelAlarm ? ' nav-alarm' : ''}`}
          onClick={() => handleNav(item.key)}
          aria-current={on ? 'page' : undefined}
        >
          {on && <span className="sp-nav-bar" />}
          <i className={`ti ti-${item.icon} sp-nav-icon`} aria-hidden="true" />
          <span className="sp-nav-label">{item.label}</span>
          {item.key === 'reports' && pendingCases > 0 && (
            <span className="sp-nav-count" title={`${pendingCases} driver conduct case${pendingCases === 1 ? '' : 's'} waiting for follow-up`}>
              {badgeText(pendingCases)}
            </span>
          )}
        </button>
      );
    }
              const isActive = desktopActiveTab === item.key;
              if (item.key === 'reports') {
                return (
                  <div key={item.key} className="sp-nav-group">
                    <button
                      type="button"
                      className={`sp-nav-item${isActive ? ' sp-nav-item--active' : ''}`}
                      onClick={() => { if (isActive) setReportsOpen((o) => !o); else { handleNav('reports'); setReportsOpen(true); } }}
                      aria-expanded={reportsOpen}
                      aria-controls="sp-reports"
                    >
                      {isActive && !reportsOpen && <span className="sp-nav-bar" />}
                      <i className={`ti ti-${item.icon} sp-nav-icon`} aria-hidden="true" />
                      <span className="sp-nav-label">{item.label}</span>
                      {pendingCases > 0 && (
                        <span className="sp-nav-count" title={`${pendingCases} driver conduct case${pendingCases === 1 ? '' : 's'} waiting for follow-up`}>
                          {badgeText(pendingCases)}
                        </span>
                      )}
                      <i className={`ti ti-chevron-down sp-nav-chev${reportsOpen ? ' sp-nav-chev--open' : ''}`} aria-hidden="true" />
                    </button>
                    {reportsOpen && (
                      <div id="sp-reports" className="sp-nav-sub" role="group" aria-label="Reports">
                        {reportNodes.map((n) => {
                          const on = isActive && shownReport === n.key;
                          return (
                            <button
                              key={n.key}
                              type="button"
                              className={`sp-nav-item sp-nav-sub-item${on ? ' sp-nav-item--active' : ''}`}
                              onClick={() => { chooseReport(n.key); handleNav('reports'); }}
                              aria-current={on ? 'page' : undefined}
                            >
                              {on && <span className="sp-nav-bar" />}
                              <span className="sp-nav-icon"><ReportIcon name={n.key} /></span>
                              <span className="sp-nav-label">{n.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <button
                  key={item.key}
                  className={[
                    'sp-nav-item',
                    isActive  ? 'sp-nav-item--active'   : '',
                    item.key === 'alerts' && fuelAlarm ? 'nav-alarm' : '',
                  ].join(' ')}
                  onClick={() => handleNav(item.key)}
                >
                  {isActive && <span className="sp-nav-bar" />}
                  <i className={`ti ti-${item.icon} sp-nav-icon`} aria-hidden="true" />
                  <span className="sp-nav-label">{item.label}</span>
                  {item.key === 'alerts' && openAlerts > 0 && (
                    <span className="sp-nav-count" title={`${openAlerts} open alert${openAlerts === 1 ? '' : 's'} you have not read, last 7 days${fuelAlarm ? ' · a new fuel theft alert' : ''}`}>
                      {badgeText(openAlerts)}
                    </span>
                  )}
                  {item.key === 'reports' && pendingCases > 0 && (
                    <span className="sp-nav-count" title={`${pendingCases} driver conduct case${pendingCases === 1 ? '' : 's'} waiting for follow-up`}>
                      {badgeText(pendingCases)}
                    </span>
                  )}
                </button>
              );
  };

  /* A group: its own row, and its pages under it. It opens when the page you
   * are on is inside it, so arriving by any other route (a deep link, the
   * map's menu) never leaves the menu looking as though you are nowhere. */
  const renderGroup = (row) => {
    const holdsCurrent = row.items.some((i) => i.key === desktopActiveTab);
    const open = openGroup === row.key;
    const count = row.key === 'g:analytics' && !open && pendingCases > 0 ? pendingCases : 0;
    return (
      <div key={row.key} className="sp-nav-group">
        <button
          type="button"
          className={`sp-nav-item${holdsCurrent && !open ? ' sp-nav-item--active' : ''}`}
          onClick={() => setPickedGroup(toggleGroup(openGroup, row.key))}
          aria-expanded={open}
          aria-controls={`sp-${row.key.replace(':', '-')}`}
        >
          {holdsCurrent && !open && <span className="sp-nav-bar" />}
          <i className={`ti ti-${row.icon} sp-nav-icon`} aria-hidden="true" />
          <span className="sp-nav-label">{row.label}</span>
          {/* Shut, the group carries what its pages would have shown, so a
              waiting case is never hidden by a closed menu. */}
          {count > 0 && (
            <span className="sp-nav-count" title={`${count} driver conduct case${count === 1 ? '' : 's'} waiting for follow-up`}>
              {badgeText(count)}
            </span>
          )}
          <i className={`ti ti-chevron-down sp-nav-chev${open ? ' sp-nav-chev--open' : ''}`} aria-hidden="true" />
        </button>
        {open && (
          <div id={`sp-${row.key.replace(':', '-')}`} className="sp-nav-sub" role="group" aria-label={row.label}>
            {row.items.map((i) => renderNavItem(i, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
    {/* Tap-anywhere-else dismissal for the tablet overlay. A button rather
        than a div so it is reachable from a keyboard and announces itself. */}
    {asOverlay && (
      <button
        type="button"
        className="app-scrim"
        aria-label="Close menu"
        onClick={() => setUserCollapsed(true)}
      />
    )}
    <aside
      className={[
        'side-panel',
        collapsed  ? 'side-panel--collapsed' : '',
        asOverlay  ? 'side-panel--overlay'   : '',
      ].filter(Boolean).join(' ')}
    >

      {/* Head: the panel's own toggle. Open, it sits at the far end of a
          labelled row (where a "put this away" control is looked for); folded,
          it is the first tile of the icon rail, on the same centre line as
          every icon under it. The glyph says which way the panel will go. */}
      <div className="side-panel__head">
        {!collapsed && <span className="side-panel__head-label">Menu</span>}
        <button
          type="button"
          className="side-panel__toggle"
          onClick={() => { foldedFor.current = null; setUserCollapsed(collapsed ? false : true); }}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
          title={collapsed ? 'Expand menu' : 'Collapse menu'}
        >
          <i className={`ti ti-layout-sidebar-left-${collapsed ? 'expand' : 'collapse'}`} aria-hidden="true" />
        </button>
      </div>

      {!collapsed && (
        <div className="side-panel__body">


          {/* Fleet status controls are part of the map and only render with map access. */}
          {can('map:read') && (() => {
            // filterKey must match cases in lib/vehicleMap.js matchesFilter()
            const stats = STATUS_STATS.map(s => ({
              ...s,
              value: waiting ? '–' : counts[s.key],
            }));
            const by = Object.fromEntries(stats.map(s => [s.key, s]));
            // Three rows, by what the figures ARE (lib/vehicleMap
            // matchesFilter): the whole fleet; the two halves it splits into,
            // Online + Offline = All; then Idling (part of Online) and the two
            // alerts, which overlap and sum to nothing.
            const order = ['all', 'online', 'offline', 'idling', 'warning', 'critical']
              // Idling, Warning and Critical are fleet:status_counts (a right
              // since 2026-11-14; technicians lost them by a fixed rule before).
              .filter(key => can('fleet:status_counts') || !FLAGGED_ONLY_HIDDEN.has(key));
            const total = counts.all || 0;
            const onShare = !waiting && total ? counts.online / total : 0;
            // The fit face of the ALL card, and the share it prints. ONLY
            // where a fleet has both kinds — Sukari's 333 tracked against 311
            // factory machines (operator, 13 Dec 2026, settling it after
            // trying it everywhere: "the change on this card should only
            // apply to organizations that have tracked and untracked units
            // like sukari. For the rest whose all are tracked, it should just
            // remain like the one that is in production").
            //
            // The card answers "why is the total bigger than the buckets
            // below it?". A fully tracked fleet has no such gap, so there is
            // nothing to answer and the plain card already says everything
            // true of it. Uniformity is not worth a card that exists to
            // explain a discrepancy that is not there.
            const showFit = Boolean(coverage && coverage.notFitted > 0);
            const activeToday = reportedToday(vehicles);
            const fitPct = coverage && coverage.total
              ? Math.round((coverage.fitted / coverage.total) * 100)
              : 0;
            return (
              <div className="sp-stats-grid" data-tour="status">
                {order.map(key => {
                  const s = by[key];
                  const isActive = activeFilter === s.filterKey;
                  // Clicking the lit card clears back to ALL, which is also
                  // what the ALL card does — so it can never leave the map
                  // filtered with nothing showing as filtered.
                  const next = isActive ? 'all' : s.filterKey;
                  // Colour on the figure only where it asks for a look: an
                  // alert with something in it. Everywhere else the dot
                  // carries the status and the figure stays ink.
                  const alert = (key === 'warning' || key === 'critical') && s.value > 0;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      className={[
                        'sp-stat-box',
                        `sp-stat-box--${s.key}`,
                        isActive ? 'sp-stat-box--active' : '',
                        alert ? 'sp-stat-box--alert' : '',
                        s.value === 0 ? 'sp-stat-box--zero' : '',
                      ].join(' ')}
                      style={{ '--stat-color': s.color }}
                      aria-pressed={isActive}
                      /* Short on purpose. This card used to explain the fit
                       * split in a paragraph, from when the figures had no
                       * room on the card; now that they are drawn, the
                       * paragraph only covered them up — it landed over the
                       * bar and swallowed the bar's own tooltip with it.
                       * Every card says the same thing here: what the click
                       * does. */
                      title={`Show ${s.label.toLowerCase()} on the map`}
                      onClick={() => applyFilter(next)}
                    >
                      {/* The ALL card has two faces. Where a fleet is part
                        * tracked and part not, it is the fit card the operator
                        * drew on 11 Dec 2026: a caption, the size with the
                        * tracked share beside it, the split bar, then the two
                        * figures on one line. Everywhere else it stays the
                        * plain figure-and-label every other card uses. */}
                      {key === 'all' && showFit ? (
                        <>
                          <span className="sp-fit-cap">Fleet size</span>
                          <span className="sp-fit-top">
                            <span className="sp-stat-num">{s.value}</span>
                            <span className="sp-fit-unit">units</span>
                            <span className="sp-fit-pct">
                              <b>{fitPct}%</b> tracked
                            </span>
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="sp-stat-num">{s.value}</span>
                          <span className="sp-stat-lbl">
                            {key !== 'all' && <i className="sp-stat-dot" aria-hidden="true" />}
                            {s.label}
                          </span>
                        </>
                      )}
                      {key === 'all' && (
                        /* The split only earns its place when there is a split
                         * to show. A fleet with a tracker on every unit gets
                         * the online/offline bar it has always had — see the
                         * note on the line below. */
                        showFit ? (
                          /* Tracked vs no tracker (operator, 11 Dec 2026). This
                           * bar used to split online/offline, which repeated
                           * the two cards directly beneath it. Fit is the one
                           * thing the card can say that the rest of the grid
                           * cannot: a unit with no tracker can never be online,
                           * so it is absent from every bucket below and the
                           * total alone never explained the difference.
                           *
                           * The exact pair is on the bar's own tooltip, so the
                           * percentages are reachable without crowding the
                           * card with a third number per side. */
                          <span
                            className="sp-stat-split sp-stat-split--fit"
                            title={`Tracked ${coverage.fitted} (${fitPct}%)\nNo tracker ${coverage.notFitted} (${100 - fitPct}%)`}
                          >
                            {coverage.fitted > 0 && <b style={{ flexGrow: coverage.fitted }} />}
                            {coverage.notFitted > 0 && <b style={{ flexGrow: coverage.notFitted }} />}
                          </span>
                        ) : (
                          // Until coverage lands (or if it fails): the split
                          // this card has always shown, online then offline.
                          <span className="sp-stat-split" aria-hidden="true">
                            {onShare > 0 && <b style={{ flexGrow: counts.online }} />}
                            {onShare > 0 && <b style={{ flexGrow: counts.offline }} />}
                          </span>
                        )
                      )}
                      {key === 'all' && showFit && (
                        /* Shown ONLY where some units have no tracker
                         * (operator, 11 Dec 2026: "if all are fitted there is
                         * no need for the wording"). "all 189 fitted" restates
                         * the 189 already above it, so on a fully fitted fleet
                         * the card says nothing new and the line is noise.
                         *
                         * Wording matters when it IS shown: "no tracker" is a
                         * unit with no device fitted, NOT a fault and NOT the
                         * same as offline. Read as a fault it would send
                         * somebody chasing 311 machines that were never meant
                         * to report. "fitted" carries that without a
                         * sentence. */
                        <span className="sp-stat-fit">
                          <span className="sp-fit-yes">{coverage.fitted} tracked</span>
                          <span className="sp-fit-no">{coverage.notFitted} no tracker</span>
                        </span>
                      )}
                      {key === 'all' && !waiting && (
                        /* Units active today (operator, 13 Dec 2026), counted
                         * as "reported since midnight" at his word. Distinct
                         * from ONLINE below: online is reporting NOW, this is
                         * has reported AT ALL today, so it is the larger of
                         * the two and does not fall away as units are shut
                         * down through the evening. The wording says
                         * "reported" rather than "active" because that is
                         * what the figure knows — a unit parked all day with
                         * a live tracker is in it.
                         *
                         * On EVERY organisation, unlike the fit figures above
                         * it ("that last line should apply to all
                         * organizations"). It answers a question every fleet
                         * has — how much of this reported at all today —
                         * where the fit split only answers one a part-tracked
                         * fleet has. So it hangs under the plain card too. */
                        <span className="sp-fit-today">
                          {activeToday} units reported today
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {/* ── Navigation ── */}
          {mainNavItems.length > 0 && (
            <nav className="sp-nav-box" data-tour="nav">
              {navRows.map(row => {
                if (row.type === 'group') return renderGroup(row);
                return renderNavItem(row.item, false);
              })}
            </nav>
          )}

          {/* ── The map's own controls, as trees ──────────────────────────
              Fleets, Units and Map layers used to be three buttons floating in
              the map's control rail, each opening a popover over the imagery.
              On a desktop they are here: the panel is already open, and a tree
              can keep one branch showing while the rest stay shut, which a
              popover cannot. The map keeps all three below 1024px, where there
              is no sidebar body to hold them.

              The flat checkbox list that used to be here said the same words
              the map's menu said and grouped nothing: "Weighbridges", "Sukari
              Oyani" and "Nyaondo" as three peers, which is three names for two
              kinds of thing. */}
          {can('map:read') && (
            <div data-tour="fleets" className="sp-trees">
              {/* No page links here since 11 Dec 2026. This block used to
                  carry Logbook, and Fuel > Audit and Metrics, as a second way
                  into three pages — which is exactly the duplication the
                  Analytics group and the Maintenance fold were made to end.
                  Units stays: it opens the map's own unit list, not a page. */}
              <FleetsTree />
              {/* No Map layers here since 2026-10-07: base map and layers are in
                  the map rail's Maps panel, live traffic is its own rail button. */}
            </div>
          )}

        </div>
      )}

      {/* ── The organisation's AI brief, at the foot ──
          Back in the sidebar (operator, 2026-10-15), at the bottom (operator,
          same day). It lived on the old right-hand map overlay, which
          MapOverlay no longer renders, so it had been gone from every screen.
          Outside the scrolling body like Fuel Audit below, so it stays put
          however long the trees get; the two never share the foot, since this
          needs map:read and that one is drawn only without it. */}
      {/* The fleet AI insight is the dashboard's (/dashboard/ai-insight,
          dashboard:read), so it is shown to whoever holds that right; it was
          hidden from technicians by a fixed rule until 2026-11-14 (they do
          not hold dashboard:read, so they still do not see it). */}
      {!collapsed && can('map:read') && can('dashboard:read') && (
        <div className="sp-foot">
          <ErrorBoundary label="Fleet AI insight">
            {/* The fleet's brief at all times (2026-12-09): a pick on the map
                does not turn it to the unit. */}
            <FleetAIInsightCard companyId={activeCompany?.id} className="sp-ai-card" />
          </ErrorBoundary>
        </div>
      )}

      {/* ── System resources at the foot ──
          Without map access the fleet tree is absent, so permitted system
          pages remain available here. */}
      {/* Fuel Metrics and Logbook are children of Analytics since 11 Dec
          2026 (lib/navGroups), so this foot section would list them a
          second time. It is kept only for an account whose grants leave
          them OUT of the menu above — with one such page there is no
          Analytics group to hold it. */}
      {!collapsed && footItems.length > 0 && !can('map:read') && (
        <div className="sp-foot">
          <nav className="sp-nav-box" aria-label="More">
            {footItems.map(item => {
              const isActive = desktopActiveTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`sp-nav-item${isActive ? ' sp-nav-item--active' : ''}`}
                  onClick={() => handleNav(item.key)}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {isActive && <span className="sp-nav-bar" />}
                  <i className={`ti ti-${item.icon} sp-nav-icon`} aria-hidden="true" />
                  <span className="sp-nav-label">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* Collapsed — icons only */}
      {collapsed && (
        mainNavItems.length > 0 && (
          <nav className="side-panel__nav" aria-label="Main" data-tour="nav">
            {/* Flattened: the rail is icons only, and an icon has nowhere to
                expand a group into. Every page keeps its own tile here, as
                before the grouping. */}
            {railItems.map(item => {
              const isActive = desktopActiveTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={[
                    'side-panel__nav-item',
                    isActive ? 'side-panel__nav-item--active'   : '',
                    item.key === 'alerts' && fuelAlarm ? 'nav-alarm' : '',
                  ].filter(Boolean).join(' ')}
                  // Reports has no tab strip: its icon opens the menu on the Reports tree.
                  onClick={() => {
                    handleNav(item.key);
                    if (item.key === 'reports') { setUserCollapsed(false); setReportsOpen(true); }
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  // The label is the only thing naming this button when the
                  // sidebar is a 56px icon rail, so it has to be readable to a
                  // screen reader and not only on hover.
                  aria-label={item.key === 'alerts' && fuelAlarm ? `${item.label}, new fuel theft alert` : item.label}
                  title={item.label}
                >
                  <i className={`ti ti-${item.icon} side-panel__nav-icon`} aria-hidden="true" />
                  {item.key === 'alerts' && openAlerts > 0 && (
                    <span className="side-panel__nav-count" aria-hidden="true">{badgeText(openAlerts)}</span>
                  )}
                  {item.key === 'reports' && pendingCases > 0 && (
                    <span className="side-panel__nav-count" aria-hidden="true">{badgeText(pendingCases)}</span>
                  )}
                </button>
              );
            })}
          </nav>
        )
      )}

      {/* Collapsed Fuel Audit, at the foot of the icon rail like the open one. */}
      {/* Same rule as the open menu's foot: only what the rail above has not
          already drawn, so Fuel Metrics and Logbook get one tile, not two. */}
      {collapsed && footItems.length > 0 && (
        <nav className="side-panel__nav side-panel__nav--foot" aria-label="More">
          {footItems.map(item => {
            const isActive = desktopActiveTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`side-panel__nav-item${isActive ? ' side-panel__nav-item--active' : ''}`}
                onClick={() => handleNav(item.key)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                title={item.label}
              >
                <i className={`ti ti-${item.icon} side-panel__nav-icon`} aria-hidden="true" />
              </button>
            );
          })}
        </nav>
      )}

      {/* The very bottom: the login page's mark in the text's own muted ink,
          beside the RAI GROUP wordmark with the version under it (the year
          stays off; the login page keeps it). Folded to the rail there is no room
          for the wordmark, so the mark names the company there. The tooltip
          carries the build and its date. */}
      <div className="side-panel__meta" title={buildDetail()}>
        {/* A mask filled with currentColor, so the mark is drawn in the
            version's ink rather than the PNG's solid black. */}
        <span
          className="side-panel__meta-mark"
          {...(collapsed ? { role: 'img', 'aria-label': 'RAI Group' } : { 'aria-hidden': true })}
        />
        <span className="side-panel__meta-text">
          {!collapsed && <span className="side-panel__meta-word">RAI GROUP</span>}
          <span className="side-panel__meta-version">{versionLabel()}</span>
        </span>
      </div>

    </aside>
    </>
  );
}
