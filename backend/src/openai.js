// OpenAI Computer Use (CUA) integration for decide/act

import OpenAI from 'openai';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load .env from project root first, then backend (backend/.env overrides)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Call OpenAI Computer Use (CUA) to decide next action or identify bug
 * @param {string} screenshotBase64 - Base64 encoded JPEG screenshot
 * @param {string} url - Current page URL
 * @param {string} appContext - Application context
 * @param {string} intent - High-level testing intent
 * @param {Array} stepHistory - History of previous steps (optional)
 * @returns {Promise<Object>} Either an action object or bug object
 */
export async function decideNextStep(screenshotBase64, url, appContext, intent, stepHistory = []) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY not configured');
  }

  // Build system prompt
  const systemPrompt = `You are a QA testing agent. Your job is to observe the current state of a web application and decide on the next action, or identify a bug.

Application Context:
${appContext}

Testing Intent:
${intent}

You must respond with a JSON object in one of two formats:

1. For a next action:
{
  "type": "action",
  "action": {
    "type": "click" | "type" | "scroll" | "navigate",
    "x": <number>,  // for click (viewport coordinates)
    "y": <number>,  // for click (viewport coordinates)
    "text": "<string>",  // for type
    "direction": "up" | "down" | "left" | "right",  // for scroll
    "url": "<string>"  // for navigate
  }
}

2. For a bug:
{
  "type": "bug",
  "title": "<bug title>",
  "description": "<detailed bug description>",
  "steps": ["step 1", "step 2", ...],  // reproduction steps
  "severity": "low" | "medium" | "high" | "critical"
}

3. If testing is complete:
{
  "type": "done"
}

Important:
- Use viewport coordinates for clicks (0,0 is top-left of visible area)
- Be specific about actions
- Only report bugs if you're confident there's an actual issue
- Include clear reproduction steps for bugs`;

  // Build user prompt with step history
  let userPrompt = `Current URL: ${url}\n\n`;
  
  if (stepHistory.length > 0) {
    userPrompt += `Previous steps:\n`;
    stepHistory.forEach((step, idx) => {
      userPrompt += `${idx + 1}. ${step.action || 'unknown'}\n`;
    });
    userPrompt += '\n';
  }

  userPrompt += `Analyze the screenshot and decide on the next action or identify a bug.`;

  try {
    // Call OpenAI Computer Use API
    // Note: As of the spec, we're using CUA-only. The actual API call may vary based on OpenAI's CUA implementation.
    // For now, we'll use the vision API with a structured output approach.
    // In production, this should use the actual Computer Use API when available.
    
    const response = await openai.chat.completions.create({
      model: 'gpt-4o', // Using GPT-4o with vision as fallback until CUA is available
      messages: [
        {
          role: 'system',
          content: systemPrompt,
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: userPrompt,
            },
            {
              type: 'image_url',
              image_url: {
                url: `data:image/jpeg;base64,${screenshotBase64}`,
              },
            },
          ],
        },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
    });

    const content = response.choices[0].message.content;
    const result = JSON.parse(content);

    // Validate response structure
    if (result.type === 'action' && result.action) {
      // Validate action type
      const validActionTypes = ['click', 'type', 'scroll', 'navigate'];
      if (!validActionTypes.includes(result.action.type)) {
        throw new Error(`Invalid action type: ${result.action.type}`);
      }
      return result;
    } else if (result.type === 'bug') {
      // Validate bug structure
      if (!result.title || !result.description || !result.steps || !result.severity) {
        throw new Error('Invalid bug object: missing required fields');
      }
      return result;
    } else if (result.type === 'done') {
      return result;
    } else {
      throw new Error(`Invalid response type: ${result.type}`);
    }
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      throw new Error(`OpenAI API error: ${error.message}`);
    } else if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse OpenAI response as JSON: ${error.message}`);
    } else {
      throw error;
    }
  }
}
