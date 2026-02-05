import express from 'express';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  setExtensionConnection,
  clearExtensionConnection,
  handleExtensionMessage,
  isExtensionConnected,
} from './wsExtension.js';
import {
  createAgent,
  getAgent,
  getAllAgents,
  updateAgentStatus,
  setStopFlag,
} from './agents.js';
import { startAgentLoop } from './loop.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load .env from project root first, then backend (backend/.env overrides)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const server = createServer(app);

// Middleware
app.use(cors());
app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Config endpoint to expose JIRA_BASE_URL to frontend
app.get('/api/config', (req, res) => {
  res.json({
    jiraBaseUrl: process.env.JIRA_BASE_URL || null,
  });
});

// Agent REST API
app.post('/api/agents', async (req, res) => {
  try {
    const { appContext, intent, startUrl } = req.body;

    if (!appContext || !intent) {
      return res.status(400).json({ error: 'appContext and intent are required' });
    }

    // Check if extension is connected
    if (!isExtensionConnected()) {
      return res.status(400).json({
        error: 'Extension not connected. Please ensure the QA Agent extension is installed and connected.'
      });
    }

    // Input validation is handled in createAgent (sanitization)
    let agent;
    try {
      agent = createAgent({ appContext, intent, startUrl });
    } catch (error) {
      return res.status(400).json({ error: error.message || 'Invalid agent configuration' });
    }

    // If extension is connected, start the loop
    if (isExtensionConnected()) {
      updateAgentStatus(agent.id, 'running');
      // Start loop asynchronously (don't await)
      startAgentLoop(agent.id).catch((error) => {
        console.error(`Error starting loop for agent ${agent.id}:`, error);
        updateAgentStatus(agent.id, 'error');
      });
    } else {
      updateAgentStatus(agent.id, 'idle');
    }

    res.status(201).json(agent);
  } catch (error) {
    console.error('Error creating agent:', error);
    res.status(500).json({ error: 'Failed to create agent' });
  }
});

app.get('/api/agents', (req, res) => {
  try {
    const agents = getAllAgents();
    res.json(agents);
  } catch (error) {
    console.error('Error getting agents:', error);
    res.status(500).json({ error: 'Failed to get agents' });
  }
});

app.get('/api/agents/:id', (req, res) => {
  try {
    const agent = getAgent(req.params.id);
    if (!agent) {
      return res.status(404).json({ error: 'Agent not found' });
    }
    res.json(agent);
  } catch (error) {
    console.error('Error getting agent:', error);
    res.status(500).json({ error: 'Failed to get agent' });
  }
});

app.post('/api/agents/:id/stop', async (req, res) => {
  try {
    const agent = getAgent(req.params.id);
    if (!agent) {
      return res.status(404).json({ error: 'Agent not found' });
    }

    // Set stop flag
    setStopFlag(req.params.id, true);
    updateAgentStatus(req.params.id, 'stopped');

    // Send stop command to extension
    const { sendStopCommand } = await import('./wsExtension.js');
    try {
      await sendStopCommand();
    } catch (error) {
      console.error('Error sending stop command to extension:', error);
    }

    res.json({ message: 'Stop command sent', agent: getAgent(req.params.id) });
  } catch (error) {
    console.error('Error stopping agent:', error);
    res.status(500).json({ error: 'Failed to stop agent' });
  }
});

app.post('/api/agents/:id/pause', async (req, res) => {
  try {
    const agent = getAgent(req.params.id);
    if (!agent) {
      return res.status(404).json({ error: 'Agent not found' });
    }

    // Set pause flag (separate from stop)
    const { setPauseFlag } = await import('./agents.js');
    setPauseFlag(req.params.id, true);
    updateAgentStatus(req.params.id, 'paused');

    // Send pause command to extension
    const { sendPauseCommand } = await import('./wsExtension.js');
    try {
      await sendPauseCommand();
    } catch (error) {
      console.error('Error sending pause command to extension:', error);
    }

    res.json({ message: 'Pause command sent', agent: getAgent(req.params.id) });
  } catch (error) {
    console.error('Error pausing agent:', error);
    res.status(500).json({ error: 'Failed to pause agent' });
  }
});

// WebSocket server setup
const wss = new WebSocketServer({ server });

wss.on('connection', (ws, req) => {
  console.log('New WebSocket connection');
  setExtensionConnection(ws);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      console.log('Received message:', data.type);
      handleExtensionMessage(data);
    } catch (error) {
      console.error('Error parsing WebSocket message:', error);
    }
  });

  ws.on('close', () => {
    console.log('WebSocket connection closed');
    clearExtensionConnection(ws);
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});
