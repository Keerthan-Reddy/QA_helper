// Jira REST API client for creating issues with attachments

import dotenv from "dotenv";

dotenv.config();

const JIRA_BASE_URL = process.env.JIRA_BASE_URL;
const JIRA_API_TOKEN = process.env.JIRA_API_TOKEN;
const JIRA_EMAIL = process.env.JIRA_EMAIL;

/**
 * Create a Jira issue with attachments
 * @param {Object} params - Issue parameters
 * @param {string} params.title - Issue title
 * @param {string} params.description - Issue description
 * @param {Array<string>} params.steps - Reproduction steps
 * @param {string} params.severity - Severity level (low, medium, high, critical)
 * @param {Array<{data: string, filename: string}>} params.evidence - Evidence attachments (base64 images)
 * @returns {Promise<string>} Jira issue key (e.g., "PROJ-123")
 */
export async function createJiraIssue({
  title,
  description,
  steps,
  severity,
  evidence = [],
}) {
  if (!JIRA_BASE_URL) {
    throw new Error("JIRA_BASE_URL not configured");
  }

  if (!JIRA_API_TOKEN || !JIRA_EMAIL) {
    throw new Error("JIRA_API_TOKEN and JIRA_EMAIL must be configured");
  }

  // Build issue description with reproduction steps
  let issueDescription = description + "\n\n";
  issueDescription += "=== Reproduction Steps ===\n";
  steps.forEach((step, index) => {
    issueDescription += `${index + 1}. ${step}\n`;
  });

  issueDescription += `\n=== Severity ===\n${severity}`;

  // Map severity to Jira priority (adjust based on your Jira setup)
  const priorityMap = {
    low: "Lowest",
    medium: "Low",
    high: "High",
    critical: "Highest",
  };

  const priority = priorityMap[severity] || "Medium";

  // Create issue payload
  // Note: Adjust project key and issue type based on your Jira setup
  // This assumes a standard Jira Cloud setup with project key from JIRA_BASE_URL
  //  const projectKey = extractProjectKey(JIRA_BASE_URL);

  const projectKey = extractProjectKey(JIRA_BASE_URL);
  if (!projectKey) {
    throw new Error(
      "JIRA_PROJECT_KEY environment variable must be set. Cannot extract project key from URL.",
    );
  }

  const issuePayload = {
    fields: {
      project: {
        key: projectKey,
      },
      summary: title,
      description: {
        type: "doc",
        version: 1,
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: issueDescription,
              },
            ],
          },
        ],
      },
      issuetype: {
        name: "Bug",
      },
      priority: {
        name: priority,
      },
    },
  };

  try {
    // Create issue
    const createResponse = await fetch(`${JIRA_BASE_URL}/rest/api/3/issue`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString("base64")}`,
      },
      body: JSON.stringify(issuePayload),
    });

    if (!createResponse.ok) {
      const errorText = await createResponse.text();
      throw new Error(`Jira API error: ${createResponse.status} ${errorText}`);
    }

    const issueData = await createResponse.json();
    const issueKey = issueData.key;

    // Add attachments (evidence screenshots)
    if (evidence.length > 0) {
      for (const attachment of evidence) {
        try {
          // Convert base64 to buffer
          const imageBuffer = Buffer.from(attachment.data, "base64");

          // Create multipart form data manually for Node.js
          const boundary = `----WebKitFormBoundary${Date.now()}`;
          const filename = attachment.filename || "evidence.jpg";

          let body = `--${boundary}\r\n`;
          body += `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n`;
          body += `Content-Type: image/jpeg\r\n\r\n`;

          const bodyBuffer = Buffer.concat([
            Buffer.from(body, "utf8"),
            imageBuffer,
            Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"),
          ]);

          // Upload attachment
          const attachResponse = await fetch(
            `${JIRA_BASE_URL}/rest/api/3/issue/${issueKey}/attachments`,
            {
              method: "POST",
              headers: {
                Authorization: `Basic ${Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString("base64")}`,
                "X-Atlassian-Token": "no-check", // Required for attachment uploads
                "Content-Type": `multipart/form-data; boundary=${boundary}`,
              },
              body: bodyBuffer,
            },
          );

          if (!attachResponse.ok) {
            console.warn(
              `Failed to attach evidence to ${issueKey}:`,
              await attachResponse.text(),
            );
            // Continue even if attachment fails
          }
        } catch (error) {
          console.warn(`Error attaching evidence to ${issueKey}:`, error);
          // Continue even if attachment fails
        }
      }
    }

    return issueKey;
  } catch (error) {
    if (error.message.includes("Jira API error")) {
      throw error;
    }
    throw new Error(`Failed to create Jira issue: ${error.message}`);
  }
}

/**
 * Extract project key from Jira base URL or environment
 * Assumes format: https://domain.atlassian.net or https://jira.domain.com
 * Returns project key from env var, or attempts to extract from URL, or null
 */
function extractProjectKey(baseUrl) {
  // First check environment variable (explicit override)
  if (process.env.JIRA_PROJECT_KEY) {
    return process.env.JIRA_PROJECT_KEY;
  }

  // Attempt to extract from URL if it contains project context
  // Some Jira instances have project keys in the URL path
  try {
    const url = new URL(baseUrl);
    // Check if URL path contains project key pattern (e.g., /projects/PROJ or /browse/PROJ-123)
    const pathMatch = url.pathname.match(/\/(?:projects|browse)\/([A-Z]+)/);
    if (pathMatch && pathMatch[1]) {
      return pathMatch[1];
    }
  } catch (error) {
    // Invalid URL, fall through to return null
  }

  // If we can't determine, return null (will use default 'QA' in createJiraIssue)
  return null;
}

/**
 * Get Jira issue URL
 * @param {string} issueKey - Issue key (e.g., "PROJ-123")
 * @returns {string} Full URL to the issue
 */
export function getJiraIssueUrl(issueKey) {
  if (!JIRA_BASE_URL) {
    return null;
  }
  return `${JIRA_BASE_URL}/browse/${issueKey}`;
}
