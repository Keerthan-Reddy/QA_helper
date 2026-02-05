// In-memory agent store and management

const agents = new Map(); // id -> agent object
let agentIdCounter = 0;

// Agent status: 'idle' | 'running' | 'stopped' | 'paused' | 'error'
export function createAgent({ appContext, intent, startUrl }) {
  const id = `agent_${Date.now()}_${++agentIdCounter}`;
  
  // Sanitize inputs
  const sanitizedAppContext = String(appContext || '').trim();
  const sanitizedIntent = String(intent || '').trim();
  const sanitizedStartUrl = startUrl ? String(startUrl).trim() : null;
  
  // Validate URL format if provided
  if (sanitizedStartUrl && !isValidUrl(sanitizedStartUrl)) {
    throw new Error('Invalid startUrl format');
  }
  
  const agent = {
    id,
    appContext: sanitizedAppContext,
    intent: sanitizedIntent,
    startUrl: sanitizedStartUrl,
    status: 'idle',
    jiraIssueKey: null,
    errorMessage: null, // Store error messages for user visibility
    createdAt: new Date().toISOString(),
  };

  agents.set(id, agent);
  return agent;
}

// Simple URL validation
function isValidUrl(url) {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export function getAgent(id) {
  return agents.get(id) || null;
}

export function getAllAgents() {
  return Array.from(agents.values());
}

export function updateAgentStatus(id, status, errorMessage = null) {
  const agent = agents.get(id);
  if (agent) {
    agent.status = status;
    if (errorMessage !== null) {
      agent.errorMessage = errorMessage;
    }
    return agent;
  }
  return null;
}

export function setAgentJiraIssue(id, jiraIssueKey) {
  const agent = agents.get(id);
  if (agent) {
    agent.jiraIssueKey = jiraIssueKey;
    return agent;
  }
  return null;
}

export function deleteAgent(id) {
  return agents.delete(id);
}

// Flag to track if agent loop should stop
const stopFlags = new Map(); // id -> boolean
// Flag to track if agent loop should pause
const pauseFlags = new Map(); // id -> boolean

export function setStopFlag(id, value = true) {
  stopFlags.set(id, value);
  // Clearing pause when stopping
  pauseFlags.delete(id);
}

export function getStopFlag(id) {
  return stopFlags.get(id) || false;
}

export function clearStopFlag(id) {
  stopFlags.delete(id);
}

export function setPauseFlag(id, value = true) {
  pauseFlags.set(id, value);
}

export function getPauseFlag(id) {
  return pauseFlags.get(id) || false;
}

export function clearPauseFlag(id) {
  pauseFlags.delete(id);
}
