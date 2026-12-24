# QA Companion

QA Companion is a first MVP of a browser extension for guided manual website testing.

## Current workflow

1. Create a test-plan Excel workbook, CSV, or TSV. Structured files can use these columns:
   `Test Case, System, Step No, Action, Target, Input, Expected Result`
2. Load the file in the extension popup.
3. Select a test case and start monitoring.
4. Perform the test in the website tab. Clicks and input events are recorded locally.
5. Mark each guided step complete as you proceed.

The importer supports native `.xlsx` files, CSV, and TSV without a server or external dependency. Word-style worksheets with `Test`, `System`, `Steps`, `Pass/Fail`, and `Comments` are mapped into guided steps automatically.

## Install locally in Chrome or Edge

1. Open `chrome://extensions` or `edge://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the `extension` folder.
4. Pin **QA Companion**, open the target website, and use the extension popup.

## Important limitation

The current build records browser interaction evidence but does not replay actions automatically. Password and credit-card fields are masked in the recorded event data. For Word for the web, keep the extension active on the browser tab containing the editor; content-editable input and toolbar clicks are recorded when the page exposes them to browser events.

## Project structure

```text
QA Companion/
├── extension/                  # Load this folder as an unpacked extension
│   ├── manifest.json
│   └── src/
│       ├── background/          # Extension service worker and shared state
│       ├── content/             # Website click/input monitoring
│       ├── lib/                 # Dependency-free XLSX reader
│       └── popup/               # Extension user interface
├── test-data/                  # Example and non-sensitive test plans
├── .env.example                # Documentation for local configuration only
├── .gitignore                  # Excludes secrets and generated output
└── README.md
```

Do not store passwords, API keys, production test data, or user credentials in the repository. Put local configuration in an untracked `.env` file at the project root; the browser extension currently does not require one.
