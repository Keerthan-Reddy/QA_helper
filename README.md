# QA Agent - Week 1 MVP

An autonomous QA testing system where a single agent can be configured with app context and high-level intent, run in a real Chrome browser (controlled via an extension), execute an observe–decide–act loop, and create a Jira ticket when it identifies a bug.

## Overview

This MVP implements:
- **Web UI (React + Node/Express):** Create and configure one QA agent; input app context and high-level intent
- **Chrome extension + backend:** Take control of a real Chrome browser; extension communicates with backend via WebSocket
- **Observe–Decide–Act loop:** Observe browser state (screenshot/URL); decide next step or "this is a bug" via LLM; act using OpenAI Computer Use agent for clicks, typing, and navigation
- **Bug verification:** A bug is "verified" when the agent concludes it is a bug (LLM/rules); no mandatory second reproduction for Week 1
- **Jira integration:** One ticket per verified bug using Jira REST API directly from Node; ticket includes reproduction steps and evidence

## Architecture

```
┌─────────────┐         ┌──────────────┐         ┌─────────────┐
│   Frontend  │────────▶│   Backend    │◀────────│  Extension  │
│   (React)   │  REST   │  (Express)   │ WebSocket│  (Chrome)   │
└─────────────┘         └──────────────┘         └─────────────┘
                              │
                              ▼
                        ┌──────────────┐
                        │ OpenAI (CUA) │
                        └──────────────┘
                              │
                              ▼
                        ┌──────────────┐
                        │ Jira REST API│
                        └──────────────┘
```

## Prerequisites

- **Node.js** 18+ and npm/yarn
- **Chrome** (latest) for extension
- **OpenAI API key** (Computer Use / CUA access)
- **Jira Cloud or Server** with REST API access
  - `JIRA_BASE_URL` (e.g., `https://your-domain.atlassian.net`)
  - `JIRA_API_TOKEN` (or equivalent auth)
  - `JIRA_EMAIL` (for API authentication)
- For production: Valid SSL certificate for `wss://` and `https://`

## Setup

### 1. Backend Setup

```bash
cd backend
npm install
```

Create a `.env` file from `.env.example`:

```bash
cp .env.example .env
```

Edit `.env` and configure:

```env
PORT=3000
OPENAI_API_KEY=your_openai_api_key_here
JIRA_BASE_URL=https://your-domain.atlassian.net
JIRA_API_TOKEN=your_jira_api_token_here
JIRA_EMAIL=your_email@example.com
```

**Note:** For production, ensure you have a valid SSL certificate if using `wss://` and `https://`. The backend supports both `ws://` (local) and `wss://` (production).

Start the backend:

```bash
npm start
# or for development with auto-reload:
npm run dev
```

The backend will run on `http://localhost:3000` (or your configured PORT).

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The frontend will run on `http://localhost:5173` (Vite default) and proxy API requests to the backend.

### 3. Extension Setup

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" (toggle in top-right)
3. Click "Load unpacked"
4. Select the `extension/` directory from this project
5. The extension will appear in your extensions list

#### Configure Extension Backend URL

1. Click the extension icon in Chrome toolbar (or go to `chrome://extensions/` and click "Options" under the extension)
2. Enter your backend WebSocket URL:
   - **Local development:** `ws://localhost:3000`
   - **Production:** `wss://your-domain.com` (requires valid SSL certificate)
3. Click "Save"

The extension will automatically connect to the backend when the page loads.

## Usage Flow

1. **Start Backend and Frontend**
   - Backend: `cd backend && npm start`
   - Frontend: `cd frontend && npm run dev`

2. **Load Extension**
   - Load the extension in Chrome (see Extension Setup above)
   - Configure the backend URL in extension options

3. **Open Target Application**
   - Open the web application you want to test in a Chrome tab
   - Keep this tab active (the extension will control this tab)

4. **Create Agent**
   - Open the frontend UI (`http://localhost:5173`)
   - Fill in the form:
     - **App Context:** Describe the application, its features, and purpose
     - **High-Level Intent:** Describe what to test and what the agent should look for
     - **Start URL (Optional):** URL where the agent should start (if not provided, agent starts from current tab)
   - Click "Create Agent"

5. **Agent Execution**
   - The agent will start the observe–decide–act loop:
     - **Observe:** Extension captures screenshot (max 1280px, JPEG quality 70) and current URL
     - **Decide:** Backend sends observation to OpenAI CUA; receives either next action or bug report
     - **Act:** Extension executes the action (click, type, scroll, navigate) in the active tab
   - Loop continues until:
     - Bug is identified → Jira ticket created → Agent stops
     - Testing complete → Agent stops
     - Max steps reached (50) → Agent stops
     - User clicks Stop/Pause → Agent stops

6. **Monitor Status**
   - The UI shows agent status (idle/running/stopped/error)
   - When running, you can click "Stop" or "Pause"
   - When a bug is reported, a Jira ticket link is displayed

## Technical Details

### Screenshot Processing

- Screenshots are captured via `chrome.tabs.captureVisibleTab`
- Resized to max 1280px (longest side) before sending to backend
- Converted to JPEG with quality 70
- Processed in an offscreen document (Manifest V3 requirement)

### WebSocket Communication

- All messages include `messageId` and `requestId` for correlation
- Request/response pattern: backend sends request, waits for response with matching `requestId`
- Observe timeout: 10 seconds (with one retry on failure)

### Action Types

The extension supports these action types:
- **`click`:** `{ type: 'click', x: number, y: number }` (viewport coordinates)
- **`type`:** `{ type: 'type', text: string }`
- **`scroll`:** `{ type: 'scroll', direction: 'up'|'down'|'left'|'right' }`
- **`navigate`:** `{ type: 'navigate', url: string }`

### Jira Integration

- Creates issues via Jira REST API (`/rest/api/3/issue`)
- Includes title, description, reproduction steps, severity
- Attaches evidence screenshots (latest and previous)
- Requires `JIRA_BASE_URL`, `JIRA_API_TOKEN`, and `JIRA_EMAIL` environment variables

### Extension Permissions

- **`<all_urls>`:** Required for capture and scripting on arbitrary sites
- **`tabs`:** Required for tab capture and management
- **`scripting`:** Required for injecting action scripts
- **`storage`:** Required for storing backend URL configuration
- **`offscreen`:** Required for image processing (Manifest V3)

## Limitations (Week 1 MVP)

- **One agent at a time:** Only one agent can run simultaneously
- **One extension connection:** Only one Chrome extension can be connected
- **In-memory state:** Agent state is lost on backend restart
- **No full audit trail:** Only screenshots needed for Jira ticket are stored
- **Chrome only:** Other browsers are not supported
- **No mandatory reproduction:** Bug verification is agent-identified only (no second run required)

## Troubleshooting

### Extension Not Connecting

- Verify backend URL is correct in extension options
- Check backend is running and accessible
- For `wss://`, ensure SSL certificate is valid
- Check browser console for WebSocket errors

### Screenshot Capture Fails

- Ensure extension has `<all_urls>` permission
- Check that target tab is active
- Verify extension is loaded and enabled

### OpenAI API Errors

- Verify `OPENAI_API_KEY` is set correctly
- Check API key has Computer Use (CUA) access
- Monitor API rate limits

### Jira Ticket Creation Fails

- Verify `JIRA_BASE_URL`, `JIRA_API_TOKEN`, and `JIRA_EMAIL` are set
- Check Jira API token has permission to create issues
- Verify project key exists (or set `JIRA_PROJECT_KEY` env var)

### Actions Not Executing

- Ensure target page allows script injection (not blocked by CSP)
- Check browser console for errors
- Verify extension has scripting permissions

## Development

### Project Structure

```
QA_helper/
├── backend/           # Node.js + Express backend
│   ├── src/
│   │   ├── index.js   # Main server entry point
│   │   ├── agents.js  # Agent store and management
│   │   ├── wsExtension.js  # WebSocket handler
│   │   ├── loop.js    # Observe-decide-act loop
│   │   ├── openai.js  # OpenAI CUA integration
│   │   └── jira.js    # Jira REST client
│   └── package.json
├── frontend/          # React + Vite frontend
│   ├── src/
│   │   ├── App.jsx
│   │   └── components/
│   │       ├── AgentForm.jsx
│   │       └── AgentStatus.jsx
│   └── package.json
└── extension/         # Chrome extension (Manifest V3)
    ├── manifest.json
    ├── background.js  # Service worker
    ├── options.html   # Options page
    ├── options.js
    ├── offscreen.html # Offscreen document for image processing
    └── offscreen.js
```

### Testing

Unit tests can be added using Jest or Vitest:
- Backend: Mock WebSocket and OpenAI in `loop.js` and `openai.js`
- Frontend: Test form submission and status polling
- Extension: Manual testing or Puppeteer/Chrome automation

## Future Enhancements (Out of Scope for MVP)

- Multiple agents running in parallel
- 24/7 continuous runs
- Full screen recording and log capture
- Mandatory reproduction step before creating ticket
- Support for non-Chrome browsers
- Database persistence for agent state
- Full audit trail with complete screenshot history

## License

ISC
