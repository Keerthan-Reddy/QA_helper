import { useState } from 'react';
import './App.css';
import AgentForm from './components/AgentForm';
import AgentStatus from './components/AgentStatus';

function App() {
  const [currentAgent, setCurrentAgent] = useState(null);

  const handleAgentCreated = (agent) => {
    setCurrentAgent(agent);
  };

  return (
    <div className="app">
      <header>
        <h1>QA Agent</h1>
      </header>
      <main>
        {!currentAgent ? (
          <AgentForm onAgentCreated={handleAgentCreated} />
        ) : (
          <AgentStatus agentId={currentAgent.id} onReset={() => setCurrentAgent(null)} />
        )}
      </main>
    </div>
  );
}

export default App;
