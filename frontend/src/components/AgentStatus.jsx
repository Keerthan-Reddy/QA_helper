import { useState, useEffect } from 'react';
import './AgentStatus.css';

function AgentStatus({ agentId, onReset }) {
  const [agent, setAgent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [jiraBaseUrl, setJiraBaseUrl] = useState(null);
  const [stopping, setStopping] = useState(false);

  // Load Jira base URL from config
  useEffect(() => {
    fetch('/api/config')
      .then((res) => res.json())
      .then((config) => {
        setJiraBaseUrl(config.jiraBaseUrl);
      })
      .catch((err) => {
        console.error('Failed to load config:', err);
      });
  }, []);

  // Poll agent status
  useEffect(() => {
    if (!agentId) return;

    const fetchAgent = async () => {
      try {
        const response = await fetch(`/api/agents/${agentId}`);
        if (!response.ok) {
          throw new Error('Failed to fetch agent');
        }
        const agentData = await response.json();
        setAgent(agentData);
        setError(null);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    // Initial fetch
    fetchAgent();

    // Poll every 2 seconds if agent is running or paused
    const interval = setInterval(() => {
      if (agent?.status === 'running' || agent?.status === 'paused') {
        fetchAgent();
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [agentId, agent?.status]);

  const handleStop = async () => {
    setStopping(true);
    try {
      const response = await fetch(`/api/agents/${agentId}/stop`, {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error('Failed to stop agent');
      }

      // Refresh agent status
      const agentData = await response.json();
      setAgent(agentData.agent);
    } catch (err) {
      setError(err.message);
    } finally {
      setStopping(false);
    }
  };

  const handlePause = async () => {
    setStopping(true);
    try {
      const response = await fetch(`/api/agents/${agentId}/pause`, {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error('Failed to pause agent');
      }

      // Refresh agent status
      const agentData = await response.json();
      setAgent(agentData.agent);
    } catch (err) {
      setError(err.message);
    } finally {
      setStopping(false);
    }
  };

  if (loading) {
    return <div className="agent-status loading">Loading agent status...</div>;
  }

  if (error) {
    return (
      <div className="agent-status error">
        <p>Error: {error}</p>
        <button onClick={onReset}>Back to Form</button>
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="agent-status">
        <p>Agent not found</p>
        <button onClick={onReset}>Back to Form</button>
      </div>
    );
  }

  const statusLabels = {
    idle: 'Idle',
    running: 'Running',
    paused: 'Paused',
    stopped: 'Stopped',
    error: 'Error',
  };

  const getStatusClass = (status) => {
    return `status-badge status-${status}`;
  };

  return (
    <div className="agent-status">
      <div className="status-header">
        <h2>Agent Status</h2>
        <button className="reset-button" onClick={onReset}>
          Create New Agent
        </button>
      </div>

      <div className="status-info">
        <div className="info-row">
          <span className="info-label">Agent ID:</span>
          <span className="info-value">{agent.id}</span>
        </div>

        <div className="info-row">
          <span className="info-label">Status:</span>
          <span className={getStatusClass(agent.status)}>
            {statusLabels[agent.status] || agent.status}
          </span>
        </div>

        {agent.startUrl && (
          <div className="info-row">
            <span className="info-label">Start URL:</span>
            <span className="info-value">
              <a href={agent.startUrl} target="_blank" rel="noopener noreferrer">
                {agent.startUrl}
              </a>
            </span>
          </div>
        )}

        {agent.jiraIssueKey && (
          <div className="info-row">
            <span className="info-label">Jira Issue:</span>
            <span className="info-value">
              {jiraBaseUrl ? (
                <a
                  href={`${jiraBaseUrl}/browse/${agent.jiraIssueKey}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="jira-link"
                >
                  {agent.jiraIssueKey}
                </a>
              ) : (
                agent.jiraIssueKey
              )}
            </span>
          </div>
        )}
      </div>

      {agent.status === 'running' && (
        <div className="action-buttons">
          <button
            onClick={handleStop}
            disabled={stopping}
            className="stop-button"
          >
            {stopping ? 'Stopping...' : 'Stop'}
          </button>
          <button
            onClick={handlePause}
            disabled={stopping}
            className="pause-button"
          >
            {stopping ? 'Pausing...' : 'Pause'}
          </button>
        </div>
      )}

      {agent.status === 'paused' && (
        <div className="action-buttons">
          <button
            onClick={handleStop}
            disabled={stopping}
            className="stop-button"
          >
            {stopping ? 'Stopping...' : 'Stop'}
          </button>
          <p className="paused-message">Agent is paused. Click Stop to end the session.</p>
        </div>
      )}

      {agent.status === 'error' && agent.errorMessage && (
        <div className="error-details">
          <p className="error-message">Error: {agent.errorMessage}</p>
        </div>
      )}

      {agent.status === 'stopped' && agent.jiraIssueKey && (
        <div className="bug-reported">
          <p className="bug-message">✓ Bug reported and Jira ticket created!</p>
          {jiraBaseUrl && (
            <a
              href={`${jiraBaseUrl}/browse/${agent.jiraIssueKey}`}
              target="_blank"
              rel="noopener noreferrer"
              className="jira-button"
            >
              View Jira Ticket
            </a>
          )}
        </div>
      )}

      <div className="agent-details">
        <h3>Agent Configuration</h3>
        <div className="detail-section">
          <strong>App Context:</strong>
          <p>{agent.appContext}</p>
        </div>
        <div className="detail-section">
          <strong>Intent:</strong>
          <p>{agent.intent}</p>
        </div>
      </div>
    </div>
  );
}

export default AgentStatus;
