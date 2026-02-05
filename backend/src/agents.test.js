// Basic unit tests for agent management
// Run with: node --experimental-vm-modules node_modules/jest/bin/jest.js
// Or add jest to package.json and use npm test

import { describe, test, expect, beforeEach } from '@jest/globals';
import {
  createAgent,
  getAgent,
  updateAgentStatus,
  setStopFlag,
  getStopFlag,
  setPauseFlag,
  getPauseFlag,
} from './agents.js';

describe('Agent Management', () => {
  beforeEach(() => {
    // Clear agents between tests (would need to export clear function)
  });

  test('should create an agent with valid inputs', () => {
    const agent = createAgent({
      appContext: 'Test app',
      intent: 'Test intent',
    });

    expect(agent).toBeDefined();
    expect(agent.id).toBeDefined();
    expect(agent.appContext).toBe('Test app');
    expect(agent.intent).toBe('Test intent');
    expect(agent.status).toBe('idle');
  });

  test('should sanitize inputs when creating agent', () => {
    const agent = createAgent({
      appContext: '  Test app  ',
      intent: '  Test intent  ',
    });

    expect(agent.appContext).toBe('Test app');
    expect(agent.intent).toBe('Test intent');
  });

  test('should reject invalid startUrl', () => {
    expect(() => {
      createAgent({
        appContext: 'Test app',
        intent: 'Test intent',
        startUrl: 'not-a-valid-url',
      });
    }).toThrow('Invalid startUrl format');
  });

  test('should update agent status', () => {
    const agent = createAgent({
      appContext: 'Test app',
      intent: 'Test intent',
    });

    updateAgentStatus(agent.id, 'running');
    const updated = getAgent(agent.id);
    expect(updated.status).toBe('running');
  });

  test('should set and get stop flag', () => {
    const agent = createAgent({
      appContext: 'Test app',
      intent: 'Test intent',
    });

    expect(getStopFlag(agent.id)).toBe(false);
    setStopFlag(agent.id, true);
    expect(getStopFlag(agent.id)).toBe(true);
  });

  test('should set and get pause flag', () => {
    const agent = createAgent({
      appContext: 'Test app',
      intent: 'Test intent',
    });

    expect(getPauseFlag(agent.id)).toBe(false);
    setPauseFlag(agent.id, true);
    expect(getPauseFlag(agent.id)).toBe(true);
  });
});
