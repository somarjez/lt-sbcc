# IPON Tracker design handoff
**Users:** members (view), admins (record). **Core task:** record a gift in under 30 seconds.

## Hierarchy
- Sidebar (sticky top bar with burger menu below 800px; table rows become cards below 600px): logo, navigation, sign in
- Header: H1, context line, one primary action (admin)
- Main: Dashboard (4 stats, 2 graphs) or one full-height table card (filters, table, pager)
- Modal: add, rename, confirm, sign in

## Tokens
- Color: ink #0a0a0a, surface #fff, background #ecece9, line #d8d8d4, focus gold #b88a2e, error #a4161a
- Type: Georgia for headings and figures, system sans for the rest
- Space 4/8/12/16; radius 8 controls, 12 cards; controls 44px tall; sidebar 220px; full width
- Tables: 10 rows per page

## States
- Loading: message in the main card
- Empty: says why nothing shows
- Error: reason plus Try again; form errors stay in the modal
- Offline: banner, reloads on reconnect
- Permission: admin screens hidden; non-admin accounts are signed out; database rules enforce it

## Accessibility (target WCAG 2.2 AA, not yet audited)
Visible focus ring, labelled fields, native dialog (focus trap, Esc), ticks have text alternatives.
Keyboard order: navigation, header action, filters, table, pager.
