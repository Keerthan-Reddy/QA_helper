// Observe-Decide-Act loop implementation

import { sendRequest, isExtensionConnected } from './wsExtension.js';
import { getAgent, updateAgentStatus, setAgentJiraIssue, getStopFlag, clearStopFlag, getPauseFlag, clearPauseFlag } from './agents.js';
import { decideNextStep } from './openai.js';
import { createJiraIssue, getJiraIssueUrl } from './jira.js';

const MAX_STEPS = 50;
const OBSERVE_TIMEOUT = 10000; // 10 seconds

// Store running loops to prevent duplicates
const runningLoops = new Set();

// Rate limiting for OpenAI API calls
let lastOpenAICall = 0;
const MIN_OPENAI_INTERVAL = 1000; // Minimum 1 second between calls

/**
 * Start the observe-decide-act loop for an agent
 * @param {string} agentId - Agent ID
 */
export async function startAgentLoop(agentId) {
  // Prevent duplicate loops
  if (runningLoops.has(agentId)) {
    console.log(`Loop already running for agent ${agentId}`);
    return;
  }

  runningLoops.add(agentId);
  clearStopFlag(agentId);

  try {
    const agent = getAgent(agentId);
    if (!agent) {
      throw new Error(`Agent ${agentId} not found`);
    }

    if (!isExtensionConnected()) {
      updateAgentStatus(agentId, 'idle');
      throw new Error('Extension not connected');
    }

    updateAgentStatus(agentId, 'running');

    const stepHistory = [];
    let lastScreenshot = null;
    let previousScreenshot = null;

    // Step 0: Navigate to startUrl if provided
    if (agent.startUrl) {
      console.log(`Navigating to startUrl: ${agent.startUrl}`);
      try {
        await sendRequest({
          type: 'act',
          action: {
            type: 'navigate',
            url: agent.startUrl,
          },
        }, OBSERVE_TIMEOUT);
        stepHistory.push({ action: `navigate(${agent.startUrl})` });
      } catch (error) {
        console.error(`Failed to navigate to startUrl:`, error);
        updateAgentStatus(agentId, 'error');
        return;
      }
    }

    // Main loop
    for (let step = 0; step < MAX_STEPS; step++) {
      // Check for stop flag
      if (getStopFlag(agentId)) {
        console.log(`Stop flag set for agent ${agentId}`);
        updateAgentStatus(agentId, 'stopped');
        break;
      }

      // Check for pause flag
      if (getPauseFlag(agentId)) {
        console.log(`Pause flag set for agent ${agentId}`);
        updateAgentStatus(agentId, 'paused');
        // Wait in a loop until pause is cleared or stop is set
        while (getPauseFlag(agentId) && !getStopFlag(agentId)) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
        // If stopped while paused, exit
        if (getStopFlag(agentId)) {
          updateAgentStatus(agentId, 'stopped');
          break;
        }
        // Resume
        updateAgentStatus(agentId, 'running');
        clearPauseFlag(agentId);
      }

      // Step 1: Observe
      console.log(`Step ${step + 1}: Observing...`);
      let observeResult;
      try {
        observeResult = await sendRequest(
          {
            type: 'observe',
          },
          OBSERVE_TIMEOUT
        );

        if (!observeResult.screenshot || !observeResult.url) {
          throw new Error('Invalid observe result: missing screenshot or URL');
        }

        // Validate screenshot format (should be base64 JPEG)
        if (!isValidBase64Image(observeResult.screenshot)) {
          throw new Error('Invalid screenshot format: expected base64 JPEG');
        }

        // Store screenshots for evidence
        previousScreenshot = lastScreenshot;
        lastScreenshot = observeResult.screenshot;
      } catch (error) {
        console.error(`Observe failed (step ${step + 1}):`, error);
        // Retry once
        try {
          observeResult = await sendRequest(
            {
              type: 'observe',
            },
            OBSERVE_TIMEOUT
          );
          previousScreenshot = lastScreenshot;
          lastScreenshot = observeResult.screenshot;
        } catch (retryError) {
          console.error(`Observe retry failed:`, retryError);
          updateAgentStatus(agentId, 'error');
          break;
        }
      }

      // Step 2: Decide
      console.log(`Step ${step + 1}: Deciding...`);
      let decision;
      try {
        // Rate limiting: ensure minimum interval between OpenAI calls
        const now = Date.now();
        const timeSinceLastCall = now - lastOpenAICall;
        if (timeSinceLastCall < MIN_OPENAI_INTERVAL) {
          await new Promise(resolve => setTimeout(resolve, MIN_OPENAI_INTERVAL - timeSinceLastCall));
        }
        lastOpenAICall = Date.now();

        decision = await decideNextStep(
          observeResult.screenshot,
          observeResult.url,
          agent.appContext,
          agent.intent,
          stepHistory
        );
      } catch (error) {
        console.error(`Decision failed:`, error);
        const errorMessage = error.message || 'OpenAI API error occurred';
        updateAgentStatus(agentId, 'error', errorMessage);
        break;
      }

      // Step 3: Act based on decision
      if (decision.type === 'bug') {
        console.log(`Bug identified: ${decision.title}`);
        
        // Create Jira ticket
        try {
          const evidence = [];
          if (lastScreenshot) {
            evidence.push({
              data: lastScreenshot,
              filename: 'bug-evidence-latest.jpg',
            });
          }
          if (previousScreenshot) {
            evidence.push({
              data: previousScreenshot,
              filename: 'bug-evidence-previous.jpg',
            });
          }

          const jiraIssueKey = await createJiraIssue({
            title: decision.title,
            description: decision.description,
            steps: decision.steps,
            severity: decision.severity,
            evidence,
          });

          setAgentJiraIssue(agentId, jiraIssueKey);
          updateAgentStatus(agentId, 'stopped');
          console.log(`Jira ticket created: ${jiraIssueKey}`);
          break;
        } catch (error) {
          console.error(`Failed to create Jira ticket:`, error);
          updateAgentStatus(agentId, 'error');
          break;
        }
      } else if (decision.type === 'done') {
        console.log(`Testing complete for agent ${agentId}`);
        updateAgentStatus(agentId, 'stopped');
        break;
      } else if (decision.type === 'action' && decision.action) {
        console.log(`Step ${step + 1}: Acting - ${decision.action.type}`);
        
        try {
          const actResult = await sendRequest(
            {
              type: 'act',
              action: decision.action,
            },
            OBSERVE_TIMEOUT
          );

          if (!actResult.ok) {
            console.warn(`Action failed:`, actResult);
          }

          // Record step in history
          stepHistory.push({
            action: `${decision.action.type}(${JSON.stringify(decision.action)})`,
            result: actResult.ok ? 'success' : 'failed',
          });
        } catch (error) {
          console.error(`Action failed:`, error);
          // Continue loop even if action fails
          stepHistory.push({
            action: `${decision.action.type}(${JSON.stringify(decision.action)})`,
            result: 'error',
          });
        }
      } else {
        console.warn(`Unknown decision type:`, decision.type);
        updateAgentStatus(agentId, 'error');
        break;
      }

      // Small delay between steps
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    if (stepHistory.length >= MAX_STEPS) {
      console.log(`Max steps (${MAX_STEPS}) reached for agent ${agentId}`);
      updateAgentStatus(agentId, 'stopped');
    }
  } catch (error) {
    console.error(`Loop error for agent ${agentId}:`, error);
    const errorMessage = error.message || 'Unexpected error in agent loop';
    updateAgentStatus(agentId, 'error', errorMessage);
  } finally {
    runningLoops.delete(agentId);
    clearStopFlag(agentId);
    clearPauseFlag(agentId);
  }
}

// Validate base64 image format
function isValidBase64Image(base64String) {
  if (!base64String || typeof base64String !== 'string') {
    return false;
  }
  // Check if it's valid base64 and looks like an image
  const base64Regex = /^[A-Za-z0-9+/=]+$/;
  return base64Regex.test(base64String) && base64String.length > 100; // Minimum reasonable size
}
