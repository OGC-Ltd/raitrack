/**
 * User accounts, as a full screen.
 *
 * ## Why it is not a Maintenance sub-tab any more
 *
 * It used to be `MaintenanceScreen`'s third view, gated on `user:create` — so
 * the roster of PEOPLE lived inside the tab about servicing VEHICLES, and the
 * only way to find it was to already know that the Maintenance tab grew an
 * extra sub-tab when you happened to be an admin. It is reached from the
 * avatar menu now, beside Account: both answer "who can use this dashboard".
 *
 * ## The shell, and what it owes UserAdminPanel
 *
 * AccountScreen's back control, so the two pages the avatar menu opens are
 * recognisably one pair. The difference is below it: this page SCROLLS as a
 * whole (`.uadm-page__body`), because the panel is one column of cards rather
 * than AccountScreen's two independent ones.
 *
 * The bar carries ONLY the way out. It had a title and a strapline for about
 * one revision; they went because the page announces itself perfectly well
 * without them — you arrive by clicking "User accounts" in the avatar menu,
 * and the panel's own first line already reads "N people · <org>", which says
 * the same thing while also being a fact. A heading that repeats the control
 * you just clicked is a row of pixels spent on nothing.
 *
 * The panel itself is unchanged and still carries no title of its own.
 * `--maint-gutter` is redeclared on the body because the panel's padding is
 * written against that token — it used to come from the Maintenance scroller.
 */

import { useCallback, useEffect, useState } from "react";
import { useAppActions } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { usePermissions } from "../../hooks/usePermissions";
import { useWayBack } from "../../hooks/useWayBack";
import ErrorBoundary from "../shared/ErrorBoundary";
import UserAdminPanel from "../body/UserAdminPanel";
import UserGroupsPanel from "../body/UserGroupsPanel";
import UserLoginActivityPanel from "../body/UserLoginActivityPanel";
import UserIamPanel from "../body/UserIamPanel";
import UserDeactivatedUnitsPanel from "../body/UserDeactivatedUnitsPanel";
import UnitStatusPanel from "../body/UnitStatusPanel";
import ConductSupervisorsPanel from "../body/ConductSupervisorsPanel";
import DeveloperAccountsPanel from "../body/DeveloperAccountsPanel";
import "./UserAdminScreen.css";

// IAM's own tabs: [id, tab, name for the error boundary].
const IAM_VIEWS = [
  ["rights", "Rights", "Access rights"],
  ["users", "Users", "Users"],
  ["groups", "Groups", "User groups"],
  ["login-activity", "Login Activity", "Login activity"],
  // The units Wialon has deactivated, to confirm with the sites (operator, 2026-11-20)
  ["deactivated-units", "Deactivated Units", "Deactivated units"],
  // Tracker and dashcam state per unit, one organisation at a time (operator, 2026-12-09)
  ["unit-status", "Unit Status", "Unit status"],
  // The people who may be named under "Feedback provided by" on a driver
  // conduct case, per organisation (operator, 2026-12-16)
  ["supervisors", "Supervisors", "Supervisors"],
  // People outside the company who signed up on /developers, to approve and
  // give organisations to (operator, 2026-12-17)
  ["developers", "Developers", "Developer accounts"],
];
/** The System Administrator's alone, as the server's routes are. */
const ADMIN_ONLY = new Set(["rights", "deactivated-units", "unit-status", "supervisors", "developers"]);

export default function UserAdminScreen() {
  const { setUserAdminOpen } = useAppActions();
  const { orgs } = useAuth();
  const { canIn } = usePermissions();
  const canViewGroups = (orgs ?? []).some((org) => canIn(org.id, "user:read"));
  // Rights, inside IAM, is the System Administrator's alone: the wildcard
  // itself, which a Director and an organisation's Admin do not hold. The
  // server refuses everybody else whatever is drawn here.
  const canRights = (orgs ?? []).some((org) => (org.permissions ?? []).includes("platform:admin"));
  // One row of tabs: Users, Groups and Login Activity for everybody who can
  // read users, and Rights in front of them for the System Administrator.
  // Nobody who cannot read users sees tabs, only the Users panel.
  const iamViews = IAM_VIEWS.filter(([id]) => !ADMIN_ONLY.has(id) || canRights);
  const [chosenView, setIamView] = useState(null);
  const iamView = iamViews.some(([id]) => id === chosenView) ? chosenView : iamViews[0][0];

  /* The crumb used to read "← Fleet" and only close, which was wrong twice
     over for an administrator without `map:read`: it named a screen they
     cannot open, and closing dropped them on whichever tab was stored rather
     than on the one it had just promised. Resolved by the same hook the
     account page uses, so both ways out agree — and the crumb takes the NAME
     form ("Fleet", "Maintenance") because it sits in a trail of ancestors
     rather than being a sentence about what it does. */
  const wayBack = useWayBack();

  const goBack = useCallback(() => {
    wayBack.go();
    setUserAdminOpen(false);
  }, [wayBack, setUserAdminOpen]);

  // Escape leaves the same way the crumb does, the contract AccountScreen
  // states — the key and the control must not land in different places.
  useEffect(() => {
    const onKey = (e) => {
      /* A dialog over this page gets the key first. The Add-user panel listens
         in the capture phase and calls preventDefault; without this check the
         same Escape would dismiss the panel AND leave the roster, which is one
         keystroke doing two things the person only asked for one of. */
      if (e.defaultPrevented) return;
      if (e.key === "Escape") goBack();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [goBack]);

  return (
    <div className="uadm-page">
      {/* The Maintenance tab's orientation strip, and for the same reason it
          exists there: with no page title below it, this is the only thing on
          screen that says where you are. The difference is that the first
          crumb here is a real ancestor you can click — Maintenance IS its own
          tab, so its crumb has nowhere to go, while this page is an overlay
          over the fleet and going back is the whole of the way out. */}
      <header className="uadm-page__bar">
        <nav className="uadm-crumbs" aria-label="Breadcrumb">
          <ol className="uadm-crumbs__list">
            <li className="uadm-crumbs__item">
              <button type="button" className="uadm-page__back" onClick={goBack}>
                ← {wayBack.crumb}
              </button>
            </li>
            <li className="uadm-crumbs__item uadm-crumbs__item--current" aria-current="page">
              IAM
            </li>
          </ol>
        </nav>
      </header>

      <div className="uadm-page__body">
        {canViewGroups && (
          <nav className="uadm-subtabs" aria-label="IAM">
            {iamViews.map(([id, label]) => (
              <button key={id} type="button" className="uadm-subtabs__item"
                      aria-current={iamView === id ? "page" : undefined}
                      onClick={() => setIamView(id)}>
                {label}
              </button>
            ))}
          </nav>
        )}
        <ErrorBoundary key={canViewGroups ? iamView : "users"}
                       label={canViewGroups ? IAM_VIEWS.find(([id]) => id === iamView)[2] : "Users"} fullSection>
          {!canViewGroups ? <UserAdminPanel />
            : iamView === "groups" ? <UserGroupsPanel />
            : iamView === "login-activity" ? <UserLoginActivityPanel />
            : iamView === "rights" && canRights ? <UserIamPanel />
            : iamView === "deactivated-units" && canRights ? <UserDeactivatedUnitsPanel />
            : iamView === "unit-status" && canRights ? <UnitStatusPanel />
            : iamView === "supervisors" && canRights ? <ConductSupervisorsPanel />
            : iamView === "developers" && canRights ? <DeveloperAccountsPanel />
            : <UserAdminPanel />}
        </ErrorBoundary>
      </div>
    </div>
  );
}
