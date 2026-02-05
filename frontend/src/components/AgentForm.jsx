import { useState } from 'react';
import './AgentForm.css';

function AgentForm({ onAgentCreated }) {
  const [appContext, setAppContext] = useState('');
  const [intent, setIntent] = useState('');
  const [startUrl, setStartUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    // Validation
    if (!appContext.trim() || !intent.trim()) {
      setError('App context and intent are required');
      setLoading(false);
      return;
    }

    try {
      const response = await fetch('/api/agents', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          appContext: appContext.trim(),
          intent: intent.trim(),
          startUrl: startUrl.trim() || undefined,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to create agent');
      }

      const agent = await response.json();
      onAgentCreated(agent);

      // Reset form
      setAppContext('');
      setIntent('');
      setStartUrl('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="agent-form" onSubmit={handleSubmit}>
      <h2>Create QA Agent</h2>

      {error && <div className="error-message">{error}</div>}

      <div className="form-group">
        <label htmlFor="appContext">
          App Context <span className="required">*</span>
        </label>
        <textarea
          id="appContext"
          value={appContext}
          onChange={(e) => setAppContext(e.target.value)}
          placeholder="Describe the application context, key features, and what the app does..."
          rows={6}
          required
        />
        <div className="help-text">
          Provide context about the application being tested (features, purpose, key areas)
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="intent">
          High-Level Intent <span className="required">*</span>
        </label>
        <textarea
          id="intent"
          value={intent}
          onChange={(e) => setIntent(e.target.value)}
          placeholder="Describe what to test and where key features might be..."
          rows={4}
          required
        />
        <div className="help-text">
          Describe what you want to test and what the agent should look for
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="startUrl">Start URL (Optional)</label>
        <input
          id="startUrl"
          type="url"
          value={startUrl}
          onChange={(e) => setStartUrl(e.target.value)}
          placeholder="https://example.com"
        />
        <div className="help-text">
          Optional: URL where the agent should start testing. If not provided, agent will start from current tab.
        </div>
      </div>

      <button type="submit" disabled={loading} className="submit-button">
        {loading ? 'Creating...' : 'Create Agent'}
      </button>
    </form>
  );
}

export default AgentForm;
