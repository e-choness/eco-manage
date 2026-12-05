# Changelog

Notable changes to EcoManage, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased][Unreleased]

### Added

- **Provisioning:** set up sites and who has access to them from the command line, or from a plan
  exported by a directory or CRM. Applying a plan again changes only what differs, and can remove
  access the plan no longer lists; new people get an invite and choose their own password.
- **Hosting on Oracle Cloud:** production images for amd64 and arm64, published to GitHub
  Container Registry, and a one-command setup that runs the demo on an Always Free Arm server
  behind a Cloudflare Tunnel, reset every night.
- **Documentation site** (VitePress), published to GitHub Pages: a user guide for every page of
  the app, deploying and running EcoManage, how it works for developers, and a reference for the
  REST API, MQTT, the database and device profiles.
- A comparison of free ways to host a demo.
- A new app icon: the switchboard with the site's flows, animated at large sizes (the sign-in
  page), with icons for phones and a web app manifest.
- A media kit: a 16:9 banner (animated SVG and PNG, light and dark) beside the wide banner, and an
  animated walkthrough of the app.

### Changed

- The "EcoManage" wordmark is set in Audiowide in the app, the documentation and the banners.
- The sign-in and invite pages show the site in 3D beside the form, with sample power flows
  moving through it.
- A demo installation shows the demo account on the sign-in page.
- The 3D model converter also runs on Arm servers, so site model uploads work there too.
- The README has a live-flow banner, an animated walkthrough, current screenshots and status
  badges.
- Every dependency is up to date, including MongoDB 9, Gotenberg 9 for report PDFs, VitePress 2
  for the documentation, Vite 8.4, the Anthropic SDK 1.x and Playwright 1.65. Existing databases
  move to MongoDB 9 as described in [Operations](./deploy/operations.md#mongodb-9).
- MongoDB is pinned to 9.0.8, Mosquitto moves to 2.1, and the 3D model converter runs on Debian 13
  with IfcOpenShell 0.9.
- The API warns when it starts if MongoDB still runs with an older version's features, until they
  are raised as described in [Operations](./deploy/operations.md#mongodb-9).
- With Anthropic as the explanations provider, the API key is sent as `Authorization: Bearer`; a
  gateway behind a custom base URL must accept it there.
- Each device stays signed in on its own: signing in on another one no longer signs the first
  out, and signing out ends only that device's session. Changing your password signs you out
  everywhere else. Everyone signs in again once after this update.
- Pages load the first time they are opened, so the app starts faster.
- Passwords need at least 8 characters when they are changed, as for new accounts.
- The object storage console in development is on `localhost:19001`, out of the port range Windows
  can reserve.
- The API's port in development can be moved with `API_HOST_PORT` when Windows reserves 3000.

### Fixed

- The API shuts down cleanly when its container stops, instead of being killed after the timeout.
- Files whose names have accents or other non-ASCII characters download under their own name.
- A download stopped part way no longer leaves the file open on the server.
- Leaving the live view while it connects no longer leaves its subscription and heartbeat running.
- Malformed requests are answered with 400 instead of a server error.
- An email address with spaces around it signs in.
- The Codespaces demo opens the app instead of a "Blocked request" page.
- An error page from a proxy shows its status instead of a parse error.

### Security

- Sign-in takes as long for an unknown address as for a wrong password.
- A refresh token that comes back after it was replaced ends its session, so a copied token stops
  working for the copy and the original alike.
- Refresh tokens are unique each time they are issued, and access tokens are only accepted when
  signed with HMAC-SHA256.
- A deactivated account can't sign in or keep a session.

## [2.0.0][2.0.0] - 2026-09-28

A rebuild of EcoManage around real devices: live site data, bills from tariffs, safe automated
control with approvals, and an edge gateway.

### Added

- **Live site:** Home shows the site as a 3D scene with power flowing between solar, battery, grid,
  EV chargers, heat pump and the building, with demand against the cap, the bill so far and
  today's prices. A 2D flow diagram replaces the scene on devices without WebGL.
- **Devices:** every device with its status, readings and a 24-hour chart; scan the site's network,
  commission new devices with checks (live read, sign, energy balance), and log maintenance.
- **History:** energy by hour, day or month for any range, totals, and CSV exports by email.
- **Bills:** bills computed from time-of-use and demand tariffs with versions over time, spending
  for any range, savings from solar and the battery, PDF statements, and uploaded utility bills
  compared with the estimate.
- **Recommendations:** rules that propose battery peak shaving, EV off-peak charging, EV limits
  near the demand cap, heat-pump pre-conditioning, storm reserve and export caps at low prices;
  each with inputs, safety checks and the expected saving, approved or declined in the Inbox, then
  carried out, verified and measured the next day.
- **Explanations:** an optional "in plain words" explanation of any recommendation from a
  language model. Owners plug in their own key for any OpenAI-compatible provider (OpenAI,
  OpenRouter, Groq, Mistral, DeepSeek, Together AI, others) or Anthropic, with a monthly token
  budget; only the recommendation's numbers are sent, never names or anything people typed.
- **Alerts:** devices going silent, solar under expectation, battery below reserve, demand near
  the cap, failed or slow commands and gateway backlogs; acknowledged, snoozed, resolved or muted,
  with remote fixes from the device profile and email notifications with escalation.
- **Inbox:** decisions, alerts and active commands in one place, with the full history.
- **Forecasts:** solar and site load for the next 48 hours from the weather.
- **Reports:** scheduled or one-off PDF, CSV and Excel reports, emailed as links.
- **Settings:** site details, solar arrays, battery, tariffs, rules and approvals, the school
  calendar, notification preferences, people and invitations with roles (owner, manager,
  installer) and expiry.
- **Site model:** generate the 3D site from the building's width and depth or its OpenStreetMap
  outline, storeys and roof array; or upload a glTF, GLB, OBJ, FBX or IFC model, converted and
  compressed in a sandbox. Place each device and the switchboard on the model.
- **Gateway:** a reference edge agent for a Raspberry Pi 5 that reads devices over Modbus TCP/RTU
  and OCPP 1.6J, keeps 7 days of readings offline, enforces safety limits on every command, and
  is claimed with the QR code on its label.
- **Audit log** of every change, with who made it and when.
- **Accessibility:** keyboard use throughout, screen-reader labels and a data table beside every
  chart; light and dark themes.
- A simulated site (Maple Grove School) and demo accounts for trying everything without hardware.

### Changed

- EcoManage now runs as a set of services with Docker Compose: API, web app, ingest, rules,
  worker, simulator and model converter, with MongoDB, Redis, an MQTT broker and object storage.
- Sign-in uses short-lived access tokens with refresh cookies; roles are per site.
- The license is now proprietary.

### Removed

- The v1 dashboards and their demo data, replaced by the pages above.

### Security

- Device connections use TLS with a client certificate per gateway, limited to its own site.
- Rate limits on the API and sign-in; secrets are no longer in the repository.

## [1.1.0][1.1.0] - 2026-05-08

### Added

- Detailed energy insights on demand.
- Container files for running the app with Docker.
- Demo seed data, a backend test suite, frontend tests and an end-to-end suite.

### Fixed

- Blank dashboards, alert badge counts, alert filters and the favicon.
- Production data and financial board updates.
- Changing a password, and the settings page's information button.
- Deprecated server packages updated; legacy code removed.

## [1.0.0][1.0.0] - 2025-07-28

### Added

- The first EcoManage: energy monitoring, analytics, optimization and financial overview
  dashboards, with sign-in and settings.

[Unreleased]: https://github.com/e-choness/eco-manage/compare/7e90daa...main
[2.0.0]: https://github.com/e-choness/eco-manage/pull/70
[1.1.0]: https://github.com/e-choness/eco-manage/pull/13
[1.0.0]: https://github.com/e-choness/eco-manage/pull/1
