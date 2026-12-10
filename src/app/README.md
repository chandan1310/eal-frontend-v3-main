# src/app – folder structure

Rule of thumb: **every screen lives inside its feature folder, and that feature's
own API services sit next to it in `services/`.** If something is used by many
features, it goes in `core/` (app-wide logic) or `shared/` (reusable UI).

```
app/
├── app.component.*, app.config*.ts, app.routes.ts   ← app shell + all routes
│
├── core/                     app-wide, not tied to one screen
│   ├── guards/               auth, role, user-type, landing-route
│   └── services/             login, holoservice (login/menu), toast, crypto,
│                             global, dsc, pdf-sign (DSC signing)
│
├── layout/                   frame shown on every page
│   ├── sidebar/
│   └── toast/
│
├── shared/                   reusable pieces used by 2+ features
│   ├── components/           file-viewer, po-challan-detail,
│   │                         auth-person-detail, query-attachments
│   ├── services/             file-viewer.service
│   ├── pipes/                number-to-words
│   └── styles/               indent-ui.css (common card/table styles)
│
└── features/
    ├── auth/                 login
    ├── home/                 home, officer-home, nashik-home   | services: count
    ├── application/          supplier side – apply + history + detail
    │   ├── applicationform-fl, applicationfrom-cl,
    │   │   applicationform-district, applicationform-district-bar,
    │   │   barapplication, application-history, barapplication-history,
    │   │   application-detail, hb-application-detail
    │   ├── components/       application-preview, ledger-apply-form
    │   └── services/         applicationform, pur-order
    ├── office/               officer side – Check Demand Raise
    │   ├── officeapplication, office-application-detail, handover-otp-modal
    │   └── services/         office, gate-pass
    ├── approval/             approval-workflow-management | services: approval-workflow
    ├── auth-person/          create-auth-person, verify-auth-persons
    │                         | services: auth-person-workflow
    ├── hologram/             hologram-account (Hologram Patrak), hologram-account-verify,
    │                         hologram-master, label-master
    │   ├── components/       hologram-account-sheet, hologram-letter
    │   └── services/         hologram, hologram-account, hologram-letter
    ├── indent/               create-indent, indent-request
    │                         | components: indent-detail, indent-list
    ├── stock/                stockentry, dispatch-entry, inventorydetails,
    │                         stock-report, stock-ledger | services: stock
    ├── wastage/              wastage-lable, wastage-review, destroy-label
    │                         | services: wastage
    ├── root/                 root-master, root-approval | services: root-master
    └── admin/                role-access-control | services: role-management
```

## Adding something new
- New screen → `features/<feature>/<screen-name>/` and add its route in `app.routes.ts`.
- New API service for that feature → `features/<feature>/services/`.
- A component used by only one feature → `features/<feature>/components/`.
- Used by 2+ features → `shared/components/`. App-wide (auth, toast…) → `core/`.
- A screen may import a service from another feature
  (e.g. many screens use `features/stock/services/stock.service`). That's fine –
  the folder tells you **who owns** it.
